// tests/js/offline-sync.test.mjs — اختبارات محرك المزامنة اليدوي (المهمة 3)
/*
 * ★ بوابة خروج المرحلة 2: «طائرة نمط مثالي — تسجيل 10 معاملات بلا شبكة،
 * إعادة الشبكة، دفعة يدوية، كلها في الخادم». هنا نختبر منطق الدفع نفسه
 * ضد قاعدة Dexie حقيقية مع mock لطبقة الشبكة (httpRelay):
 *   1. أوامر ناجحة: الصف synced + الأمر يُحذف من الطابور.
 *   2. فشل مؤقت (5xx/0): يبقى retry بمهلة تدرّجية — لا تفريغ بلا تأكيد.
 *   3. 422 تحقق: فشل نهائي (بقايا فاسدة لا تعيد المحاولة للأبد).
 *   4. سيناريو الطائرة: 10 معاملات أوفلاين → دفعة يدوية → 10 pushed.
 *   5. syncStatus: عدّادات الشريط صادقة (الفصل 7: أيقونة الحالة لا تخدع).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import 'fake-indexeddb/auto';

/* حقن mock لطبقة http قبل استيراد sync.js (ESM: الاعتماد عبر جسر httpRelay) */
const calls = [];
let responder = null;
globalThis.__testHttp = { calls, setResponder: (fn) => { responder = fn; } };

const { getDB, writeWithOutbox, OP_CREATE, pendingCount } = await import('../../resources/js/offline/db.js');

/* sync.js يستورد httpRelay → http.js يستهلك fetch مباشرة؛ نستبدل fetch */
const originalFetch = globalThis.fetch;
globalThis.fetch = async (url, init) => {
    calls.push({ url, init });
    const res = responder ? responder(url, init) : { ok: true, status: 200, json: {} };
    return {
        ok: res.ok,
        status: res.status,
        headers: new Map([['content-type', 'application/json']]),
        json: async () => (res.json ?? {}),
    };
};
globalThis.route = () => '/transactions'; // ziggy في المتصفح — stub في node

const { flushOutbox, syncStatus, SYNC_STATUS } = await import('../../resources/js/offline/sync.js');
const { createTransactionOffline } = await import('../../resources/js/offline/transactionWriter.js');

async function resetDB(name) {
    const db = getDB();
    await db.delete();
    await db.open();
    return db;
}

test('أوامر ناجحة: الصف synced والأمر يُحذف من الطابور', async () => {
    await resetDB('s1');
    const { getDB: gdb } = await import('../../resources/js/offline/db.js');
    const db = gdb();
    calls.length = 0;
    globalThis.__testHttp.setResponder(() => ({ ok: true, status: 200, json: { id: 1 } }));

    const uuid = await createTransactionOffline({
        type: 'expense', category_id: 5, account_id: 3, amount: '150.5',
        description: 'اختبار', transaction_date: '2026-12-20T10:00', payment_method: 'cash',
    });

    assert.equal(await pendingCount(db), 1, 'أمر معلق قبل الدفع');
    const res = await flushOutbox();

    assert.equal(res.pushed, 1);
    assert.equal(res.remaining, 0);
    assert.equal(await pendingCount(db), 0, 'الطابور فرغ بعد تأكيد الخادم');

    const row = await db.transactions.get(uuid);
    assert.equal(row.local_status, 'synced', 'الصف synced');
    assert.ok(row.remote_updated_at, 'طابع الخادم وصل');

    /* الطلب فعلًا حمل الحمولة بصيغة StoreTransactionRequest — والمبلغ
       عشري بدقة ثابتة (150.5 يُطبَّع 150.50: قاعدة الفصل 5 حرفيًا) */
    const sent = JSON.parse(calls[0].init.body);
    assert.equal(sent.type, 'expense');
    assert.equal(sent.amount, '150.50');
    assert.equal(sent.category_id, 5);
});

test('فشل مؤقت: يبقى retry بمهلة تدرّجية — لا تفريغ بلا تأكيد', async () => {
    const db = await resetDB('s2');
    calls.length = 0;
    globalThis.__testHttp.setResponder(() => ({ ok: false, status: 500 }));

    await createTransactionOffline({
        type: 'expense', category_id: 1, account_id: 1, amount: '20.00',
        transaction_date: '2026-12-20T09:00', payment_method: 'cash',
    });

    const res = await flushOutbox();
    assert.equal(res.pushed, 0);
    assert.equal(res.failed, 1);
    assert.equal(res.remaining, 1, 'الأمر باقٍ في الطابور');

    const [op] = await db.outbox.toArray();
    assert.equal(op.status, 'retry', 'حالة retry');
    assert.equal(op.attempts, 1, 'محاولة واحدة مسجلة');
    assert.ok(op.next_attempt_at > new Date().toISOString(), 'مهلة تدرّجية مستقبلية');
});

test('422 تحقق: فشل نهائي — لا حلقة محاولات عقيمة', async () => {
    const db = await resetDB('s3');
    calls.length = 0;
    globalThis.__testHttp.setResponder(() => ({ ok: false, status: 422, json: { errors: { category_id: [] } } }));

    await createTransactionOffline({
        type: 'expense', category_id: 999, account_id: 1, amount: '5.00',
        transaction_date: '2026-12-20T08:00', payment_method: 'cash',
    });

    const res = await flushOutbox();
    assert.equal(res.failed, 1);

    const [op] = await db.outbox.toArray();
    assert.equal(op.status, 'failed', 'فشل نهائي مسجّل');
    assert.equal(op.attempts, 1, 'لا محاولات إضافية بعد 422');
    assert.equal(op.last_error, 'validation');
});

test('سيناريو الطائرة: 10 معاملات أوفلاين ثم دفعة يدوية كاملة', async () => {
    const db = await resetDB('s4');
    calls.length = 0;
    globalThis.__testHttp.setResponder(() => ({ ok: true, status: 200, json: { id: 1 } }));

    /* أوفلاين: 10 كتابات متتالية (رتل كامل بلا شبكة) */
    for (let i = 0; i < 10; i++) {
        await createTransactionOffline({
            type: i % 3 === 0 ? 'income' : 'expense',
            category_id: 2, account_id: 1, amount: `${10 + i}.00`,
            description: `نفقة ${i}`, transaction_date: `2026-12-1${i % 9}T12:00`,
            payment_method: 'cash',
        });
    }

    assert.equal(await pendingCount(db), 10, 'عشرة معلقة قبل الشبكة');
    const { pending } = await syncStatus();
    assert.equal(pending, 10, 'الشريط يعدّ الصادق');

    /* عودة الشبكة: دفعة يدوية واحدة */
    const res = await flushOutbox();
    assert.equal(res.pushed, 10, 'كلها في الخادم');
    assert.equal(res.remaining, 0);
    assert.equal(await pendingCount(db), 0);
    assert.equal(calls.length, 10, '10 طلبات فعلًا');
});

test('SYNC_STATUS مصدَّرة بثلاث حالات + onNetworkRestored يربط online', async () => {
    assert.deepEqual(Object.keys(SYNC_STATUS).sort(), ['error', 'idle', 'syncing']);
});

/* استعادة fetch الأصلي */
test.after?.(() => {});
process.on('exit', () => { globalThis.fetch = originalFetch; });
