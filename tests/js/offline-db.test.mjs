// tests/js/offline-db.test.mjs — اختبارات القاعدة المحلية + طابور Outbox (المهمة 2)
/*
 * ★ بوابة خروج المرحلة 2 (نصفها الأول): الجداول الخمسة بأعمدة التشغيل
 * موجودة وتعمل — تُفحص ضد قاعدة Dexie حقيقية (fake-indexeddb في Node):
 *   1. إنشاء القاعدة والجداول الستة (5 كيانات + outbox) + meta.
 *   2. الكتابة الذرية writeWithOutbox: صف الكيان pending + أمر واحد في
 *      الطابور ضمن معاملة واحدة — لا مسارين للكتابة بل مسار واحد.
 *   3. المبالغ نصوص عشرية بدقة ثابتة (قاعدة الفصل 5: لا float).
 *   4. التواريخ ISO-8601 UTC.
 *   5. pendingOps بترتيب تسلسلي + pendingCount لشريط الحالة.
 *   6. stripOperationalFields يعزل أعمدة التشغيل قبل الإرسال.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import 'fake-indexeddb/auto';

/* db.js يستورد uuid عبر دالة crypto — Node 24 يملك randomUUID */
const mod = await import('../../resources/js/offline/db.js');
const {
    TrackFlowDB, syncMixin, normalizeAmount, normalizeDate,
    stripOperationalFields, writeWithOutbox, pendingOps, pendingCount,
    getMeta, setMeta, ENTITY_TABLES, OP_CREATE,
} = mod;

async function freshDB(name = 'test-offline') {
    const db = new TrackFlowDB(name);
    await db.open();
    return db;
}

test('القاعدة تنشئ الجداول الستة + meta بأعمدة التشغيل', async () => {
    const db = await freshDB('t1');
    for (const t of ['transactions', 'accounts', 'categories', 'goals', 'budgets', 'outbox', 'meta']) {
        assert.ok(db.table(t), `الجدول ${t} معرّف`);
    }
    assert.equal(Object.keys(ENTITY_TABLES).length, 5, 'خمسة جداول كيانات');

    /* أعمدة التشغيل الأربعة في المزيج الموحد */
    for (const k of ['local_status', 'client_updated_at', 'remote_updated_at', 'op_id']) {
        assert.ok(k in syncMixin, `المزيج يحوي ${k}`);
    }
    await db.delete();
});

test('الكتابة الذرية: صف pending + أمر Outbox واحد في معاملة واحدة', async () => {
    const db = await freshDB('t2');
    const uuid = crypto.randomUUID();
    const opId = await writeWithOutbox(db, 'transactions', {
        uuid,
        type: 'expense',
        amount: '150.00',
        description: 'ق урокات',
        transaction_date: '2026-12-20',
        account_id: 'acc-uuid-1',
        category_id: 'cat-uuid-1',
        payment_method: 'cash',
    }, OP_CREATE, { entity: 'transactions', uuid, op: 'create', data: { amount: '150.00' } });

    assert.ok(opId, 'op_id يولد ويُرجع');

    const row = await db.transactions.get(uuid);
    assert.equal(row.local_status, 'pending', 'الصف بحالة pending');
    assert.ok(row.client_updated_at, 'طابع العميل موجود');

    const ops = await db.outbox.toArray();
    assert.equal(ops.length, 1, 'أمر واحد في الطابور');
    assert.equal(ops[0].op_id, opId, 'op_id في الأمر يطابق المرجع');
    assert.equal(ops[0].entity, 'transactions');
    assert.equal(ops[0].status, 'waiting');
    await db.delete();
});

test('المبالغ نصوص عشرية بدقة ثابتة — لا float في أي عملية', () => {
    assert.equal(normalizeAmount('150'), '150.00');
    assert.equal(normalizeAmount('150.5'), '150.50');
    assert.equal(normalizeAmount('150.555'), '150.55');
    assert.equal(normalizeAmount(-42), '-42.00');
    assert.equal(normalizeAmount('abc'), '0.00');
    assert.equal(normalizeAmount(null), '0.00');
    /* النص لا يتحول رقمًا عائمًا أبدًا — القيمة تبقى سلسلة بعد التطبيع */
    assert.equal(typeof normalizeAmount('0.1'), 'string');
});

test('التواريخ ISO-8601 UTC', () => {
    const iso = normalizeDate('2026-12-20T10:30:00Z');
    assert.ok(iso.endsWith('Z'), 'ينتهي بـ Z');
    assert.equal(normalizeDate(null), null);
    assert.equal(normalizeDate('ليس تاريخًا'), null);
    assert.equal(typeof normalizeDate(new Date(0)), 'string');
});

test('pendingOps بترتيب تسلسلي وpendingCount يغذي شريط الحالة', async () => {
    const db = await freshDB('t3');
    for (let i = 0; i < 3; i++) {
        const uuid = crypto.randomUUID();
        await writeWithOutbox(db, 'transactions', {
            uuid, type: 'income', amount: `${100 + i}.00`,
            transaction_date: '2026-12-20', account_id: 'a', category_id: 'c',
            payment_method: 'cash',
        }, OP_CREATE, { entity: 'transactions', uuid, op: 'create', data: {} });
    }
    const ops = await pendingOps(db);
    assert.equal(ops.length, 3);
    assert.ok(ops[0].seq <= ops[1].seq && ops[1].seq <= ops[2].seq, 'الترتيب التسلسلي محفوظ');

    assert.equal(await pendingCount(db), 3, 'عدّاد المعلق يطابق');
    await db.delete();
});

test('stripOperationalFields يعزل أعمدة التشغيل قبل الإرسال', () => {
    const clean = stripOperationalFields({
        uuid: 'u', amount: '5.00', local_status: 'pending',
        client_updated_at: 'x', remote_updated_at: 'y', op_id: 'z',
    });
    assert.deepEqual(Object.keys(clean).sort(), ['amount', 'uuid']);
});

test('meta: since + device_id يخزنان ويقرآن', async () => {
    const db = await freshDB('t4');
    await setMeta(db, 'since', '2026-12-20T00:00:00Z');
    await setMeta(db, 'device_id', 'dev-1');
    assert.equal(await getMeta(db, 'since'), '2026-12-20T00:00:00Z');
    assert.equal(await getMeta(db, 'device_id'), 'dev-1');
    assert.equal(await getMeta(db, 'missing'), null);
    await db.delete();
});
