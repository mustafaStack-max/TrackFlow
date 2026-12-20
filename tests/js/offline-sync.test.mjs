// tests/js/offline-sync.test.mjs — اختبارات محرك المزامنة عبر /api/sync (المهمتان 3+4)
/*
 * ★ عقد المرحلة 3 من الخطة: الدفعة الواحدة ثنائية الاتجاه.
 *   1. طلب التوكن: /api/sync/token بجلسة الويب (CSRF) ثم Bearer للدفعة.
 *   2. الدفعة: POST /api/sync { ops: [...] } → verdicts + changes.
 *   3. applied يفرغ الأمر ويجعل الصف synced؛ skipped-duplicate كذلك.
 *   4. 401: إعادة إصدار التوكن مرة واحدة ثم محاولة أخيرة.
 *   5. فشل مؤقت: مهلة تدرّجية — الطابور لا يُفرَّغ إلا بتأكيد الخادم.
 *   6. conflict: يبقى معلمًا failed لحل المستخدم.
 *   7. since يتقدم لزمن الخادم بعد كل دفعة ناجحة.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import 'fake-indexeddb/auto';

/* عدسة الشبكة: كل fetch يمر هنا */
const calls = [];
let responder = null;
const setResponder = (fn) => { responder = fn; };

const originalFetch = globalThis.fetch;
globalThis.fetch = async (url, init = {}) => {
    calls.push({ url: String(url), init });
    const res = responder ? responder(String(url), init) : { ok: true, status: 200, json: {} };
    return {
        ok: res.ok,
        status: res.status,
        headers: new Map([['content-type', 'application/json']]),
        json: async () => (res.json ?? {}),
    };
};

/* document غير موجود في node — csrfHeaders تتعامل مع غيابه */
globalThis.document = undefined;

const { getDB, pendingCount } = await import('../../resources/js/offline/db.js');
const { flushOutbox, syncStatus, SYNC_STATUS, registerBackgroundSync } = await import('../../resources/js/offline/sync.js');
const { createTransactionOffline } = await import('../../resources/js/offline/transactionWriter.js');

async function fresh(name) {
    const db = getDB();
    await db.delete();
    await db.open();
    return db;
}

/* ── عقد /api/sync الجديد ── */

function okSyncResponse(ops) {
    return {
        ok: true, status: 200,
        json: {
            verdicts: ops.map((o) => ({ op_id: o.op_id, verdict: 'applied', row: {} })),
            changes: { transactions: [], accounts: [], categories: [] },
            server_time: '2026-12-20T12:00:00Z',
        },
    };
}

test('الدفعة عبر /api/sync: توكن أولاً ثم Bearer، والصف synced', async () => {
    const db = await fresh('a1');
    calls.length = 0;
    setResponder((url) => {
        if (url.includes('/api/sync/token')) {
            return { ok: true, status: 200, json: { token: 'tok-1', expires_at: '2027-01-19T00:00:00Z' } };
        }
        if (url.includes('/api/sync')) {
            const body = JSON.parse(globalThis.__lastBody);
            return okSyncResponse(body.ops);
        }
        return { ok: false, status: 404, json: {} };
    });
    /* اعتراض الجسم لكل طلب /api/sync */
    const realFetch = globalThis.fetch;
    globalThis.fetch = async (url, init) => {
        if (String(url).includes('/api/sync') && init.body) globalThis.__lastBody = init.body;
        return realFetch(url, init);
    };

    const uuid = await createTransactionOffline({
        type: 'expense', category_id: 5, account_id: 3, amount: '150.5',
        description: 'اختبار', transaction_date: '2026-12-20T10:00', payment_method: 'cash',
    });

    const res = await flushOutbox();

    assert.equal(res.pushed, 1, 'أمر واحد مدفوع');
    assert.equal(res.remaining, 0);

    const row = await db.transactions.get(uuid);
    assert.equal(row.local_status, 'synced', 'الصف synced');
    assert.ok(row.remote_updated_at, 'طابع الخادم مسجل');

    /* الترويسة الفعلية: Bearer للدفعة (لا كوكي) */
    const syncCall = calls.find((c) => c.url.includes('/api/sync') && !c.url.includes('token'));
    assert.ok(syncCall, 'طلب الدفعة وصل /api/sync');
    assert.equal(syncCall.init.headers.Authorization, 'Bearer tok-1', 'توكن Bearer');
    assert.ok(syncCall.init.headers['Content-Type'].includes('json'));

    /* الحمولة بصيغة عقد الدفعة */
    const sent = JSON.parse(syncCall.init.body);
    assert.equal(sent.ops.length, 1);
    assert.equal(sent.ops[0].entity, 'transactions');
    assert.equal(sent.ops[0].op, 'create');
    assert.equal(sent.ops[0].payload.amount, '150.50', 'مبلغ عشري ثابت');

    /* since تقدم لزمن الخادم */
    const since = await db.meta.get('since');
    assert.equal(since.value, '2026-12-20T12:00:00Z');

    globalThis.fetch = realFetch;
});

test('401 مرة واحدة: إعادة إصدار التوكن ثم دفعة ناجحة', async () => {
    const db = await fresh('a2');
    calls.length = 0;
    let tokenCalls = 0;
    let sync401 = true;
    setResponder((url) => {
        if (url.includes('/api/sync/token')) {
            tokenCalls += 1;
            return { ok: true, status: 200, json: { token: `tok-${tokenCalls}` } };
        }
        if (url.includes('/api/sync')) {
            if (sync401) { sync401 = false; return { ok: false, status: 401, json: {} }; }
            const body = JSON.parse(globalThis.__lastBody);
            return okSyncResponse(body.ops);
        }
        return { ok: false, status: 404, json: {} };
    });
    const realFetch = globalThis.fetch;
    globalThis.fetch = async (url, init) => {
        if (String(url).includes('/api/sync') && !String(url).includes('token') && init.body) {
            globalThis.__lastBody = init.body;
        }
        return realFetch(url, init);
    };

    await createTransactionOffline({
        type: 'income', category_id: 1, account_id: 1, amount: '500.00',
        transaction_date: '2026-12-20T11:00', payment_method: 'cash',
    });

    const res = await flushOutbox();
    assert.equal(res.pushed, 1, 'الدفعة نجحت بعد إعادة الإصدار');
    assert.equal(tokenCalls, 2, 'توكن أُعيد إصداره مرة واحدة');

    globalThis.fetch = realFetch;
});

test('فشل مؤقت: retry بمهلة تدرّجية — الطابور لا يفرغ بلا تأكيد', async () => {
    const db = await fresh('a3');
    calls.length = 0;
    setResponder((url) => {
        if (url.includes('/api/sync/token')) {
            return { ok: true, status: 200, json: { token: 'tok-x' } };
        }
        return { ok: false, status: 503, json: {} };
    });

    await createTransactionOffline({
        type: 'expense', category_id: 1, account_id: 1, amount: '20.00',
        transaction_date: '2026-12-20T09:00', payment_method: 'cash',
    });

    const res = await flushOutbox();
    assert.equal(res.pushed, 0);
    assert.equal(res.remaining, 1, 'باقٍ في الطابور');

    const [op] = await db.outbox.toArray();
    assert.equal(op.status, 'retry');
    assert.ok(op.next_attempt_at > new Date().toISOString());
});

test('conflict: يبقى معلمًا failed لحل المستخدم', async () => {
    const db = await fresh('a4');
    calls.length = 0;
    setResponder((url) => {
        if (url.includes('/api/sync/token')) {
            return { ok: true, status: 200, json: { token: 'tok-c' } };
        }
        const body = JSON.parse(globalThis.__lastBody);
        return {
            ok: true, status: 200,
            json: {
                verdicts: body.ops.map((o) => ({ op_id: o.op_id, verdict: 'conflict', reason: 'account-not-found' })),
                changes: {},
                server_time: '2026-12-20T13:00:00Z',
            },
        };
    });
    const realFetch = globalThis.fetch;
    globalThis.fetch = async (url, init) => {
        if (String(url).includes('/api/sync') && !String(url).includes('token') && init.body) {
            globalThis.__lastBody = init.body;
        }
        return realFetch(url, init);
    };

    await createTransactionOffline({
        type: 'expense', category_id: 1, account_id: 999, amount: '5.00',
        transaction_date: '2026-12-20T08:00', payment_method: 'cash',
    });

    const res = await flushOutbox();
    assert.equal(res.pushed, 0);

    const [op] = await db.outbox.toArray();
    assert.equal(op.status, 'failed', 'تعارض معلم failed');
    assert.equal(op.last_error, 'account-not-found');

    globalThis.fetch = realFetch;
});

test('سيناريو الطائرة الكامل: 10 أوفلاين → دفعة واحدة → 10 في الخادم', async () => {
    const db = await fresh('a5');
    calls.length = 0;
    setResponder((url) => {
        if (url.includes('/api/sync/token')) {
            return { ok: true, status: 200, json: { token: 'tok-flight' } };
        }
        const body = JSON.parse(globalThis.__lastBody);
        return okSyncResponse(body.ops);
    });
    const realFetch = globalThis.fetch;
    globalThis.fetch = async (url, init) => {
        if (String(url).includes('/api/sync') && !String(url).includes('token') && init.body) {
            globalThis.__lastBody = init.body;
        }
        return realFetch(url, init);
    };

    for (let i = 0; i < 10; i++) {
        await createTransactionOffline({
            type: i % 3 === 0 ? 'income' : 'expense',
            category_id: 2, account_id: 1, amount: `${10 + i}.00`,
            description: `نفقة ${i}`, transaction_date: `2026-12-1${i % 9}T12:00`,
            payment_method: 'cash',
        });
    }
    assert.equal(await pendingCount(db), 10, 'عشرة معلقة بلا شبكة');

    const res = await flushOutbox();
    assert.equal(res.pushed, 10, 'كلها في الخادم بدفعة واحدة');
    assert.equal(res.remaining, 0);
    assert.equal(await pendingCount(db), 0);

    /* طلب الدفعة الواحد حمل العشرة — عقد «الدفعة الواحدة» حرفيًا */
    const syncCall = calls.find((c) => c.url.includes('/api/sync') && !c.url.includes('token'));
    const sent = JSON.parse(syncCall.init.body);
    assert.equal(sent.ops.length, 10);

    globalThis.fetch = realFetch;
});

test('SYNC_STATUS + syncStatus: عدادات الشريط صادقة', async () => {
    assert.deepEqual(Object.keys(SYNC_STATUS).sort(), ['error', 'idle', 'syncing']);
    const db = await fresh('a6');
    const { pending, failed } = await syncStatus();
    assert.equal(pending, 0);
    assert.equal(failed, 0);
});

process.on('exit', () => { globalThis.fetch = originalFetch; });
