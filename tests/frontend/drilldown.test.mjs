/**
 * ★ اختبارات مساعدات drilldown النقية (node --test).
 * تشغيل: npm test — الملف تحت الاختبار نقية بلا أي استورد (نمط recurring.test.mjs).
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import {
    DRILL_KINDS,
    drillIcon,
    buildDrillQuery,
    groupSpan,
    arDateLabel,
    drillTitle,
    drillSubtitle,
    drillSummaryRows,
    buildTransactionsHref,
} from '../../resources/js/shared/lib/drilldown.js';

/* ── بناء الاستعلام ── */

test('نقطة يوم: date + نطاق الفترة يُمرّر كما هو', () => {
    const q = buildDrillQuery(
        { kind: DRILL_KINDS.day, date: '2026-12-12' },
        { range: 'month' }
    );
    assert.deepEqual(q, { date: '2026-12-12', range: 'month' });
});

test('نقرة فئة: category + قصر النوع على المصروف (الدونات للمصروف تحديدًا)', () => {
    const q = buildDrillQuery(
        { kind: DRILL_KINDS.category, categoryId: 7 },
        { range: 'custom', from: '2026-12-01', to: '2026-12-31' }
    );
    assert.equal(q.category, 7);
    assert.equal(q.type, 'expense');
    assert.equal(q.range, 'custom');
    assert.equal(q.from, '2026-12-01');
});

test('فئة غير المصنف: القيمة الحارسة none تصعد كما هي', () => {
    const q = buildDrillQuery({ kind: DRILL_KINDS.category }, {});
    assert.equal(q.category, 'none');
});

test('نقرة حساب: account يُمرّر بلا فرض نوع', () => {
    const q = buildDrillQuery(
        { kind: DRILL_KINDS.account, accountId: 3 },
        { range: 'month' }
    );
    assert.deepEqual(q, { account: 3, range: 'month' });
});

/* ── التسمية العربية ── */

test('arDateLabel: صيغة «12 دجن 2026» لا تسقط الشهر', () => {
    assert.equal(arDateLabel('2026-12-12'), '12 دجن 2026');
    assert.equal(arDateLabel('2026-01-05'), '5 ينا 2026');
});

test('arDateLabel: قيمة غير تاريخ تُعاد خاملة — لا انفجار', () => {
    assert.equal(arDateLabel('نص'), 'نص');
    assert.equal(arDateLabel(null), '');
});

test('drillTitle: عنوان يشرح السياق لا مجرد «تفاصيل»', () => {
    assert.equal(
        drillTitle({ kind: DRILL_KINDS.day, date: '2026-12-12' }),
        'معاملات 12 دجن 2026'
    );
    assert.equal(
        drillTitle({ kind: DRILL_KINDS.category, categoryName: 'مطعم' }),
        'فئة: مطعم'
    );
    assert.equal(
        drillTitle({ kind: DRILL_KINDS.account, accountName: 'البنك' }),
        'حساب: البنك'
    );
});

/* ── شريط الملخص ── */

test('drillSummaryRows: مجموع يوم فيه دخل ومصروف يظهر الثلاثة', () => {
    const rows = drillSummaryRows({ count: 2, income: 150, expense: 33 });
    assert.equal(rows.length, 3);
    assert.equal(rows[0].value, '2');
    assert.equal(rows[1].value, '+150.00');
    assert.equal(rows[2].value, '-33.00');
});

test('drillSummaryRows: يوم مصروف فقط لا يخترع صف دخل بصفر', () => {
    const rows = drillSummaryRows({ count: 2, income: 0, expense: 33 });
    assert.equal(rows.length, 2);
});

/* ── رابط «عرض الكل» ── */

test('نقرة يوم: الرابط يقيّد from=to=نفس اليوم', () => {
    const href = buildTransactionsHref(
        { kind: DRILL_KINDS.day, date: '2026-12-12' },
        {}
    );
    assert.equal(href, '/transactions?from=2026-12-12&to=2026-12-12');
});

test('نقرة فئة: الرابط يحمل الفئة ونطاق الفترة من اللوحة', () => {
    const href = buildTransactionsHref(
        { kind: DRILL_KINDS.category, categoryId: 7, type: 'expense' },
        { from: '2026-12-01', to: '2026-12-31' }
    );
    const p = new URLSearchParams(href.split('?')[1]);
    assert.equal(p.get('category'), '7');
    assert.equal(p.get('type'), 'expense');
    assert.equal(p.get('from'), '2026-12-01');
    assert.equal(p.get('to'), '2026-12-31');
});

test('نقرة حساب: الرابط يحمل الحساب فقط', () => {
    const href = buildTransactionsHref(
        { kind: DRILL_KINDS.account, accountId: 3 },
        {}
    );
    assert.equal(href, '/transactions?account=3');
});

test('بلا سياق: الرابط نظيف بلا معاملات فارغة', () => {
    assert.equal(buildTransactionsHref({}, {}), '/transactions');
});

/* ── الأيقونة ── */

test('كل سياق له أيقونة — والغير معروف يسقط لعدسة', () => {
    assert.equal(drillIcon(DRILL_KINDS.day), '📅');
    assert.equal(drillIcon('weird'), '🔎');
});

/* ── نطاق مجموعة الباكت (أسبوع/شهر) ── */

test('groupSpan: الدقة اليومية ترجع null — يرسل date واحدًا', () => {
    assert.equal(groupSpan('2026-12-12', 'day'), null);
    assert.equal(groupSpan('2026-12-12', null), null);
});

test('groupSpan: شهر يغطي أوله لآخره (بما فيهم فبراير 28/29)', () => {
    assert.deepEqual(groupSpan('2026-12-01', 'month'), {
        from: '2026-12-01',
        to: '2026-12-31',
    });
    assert.deepEqual(groupSpan('2028-02-01', 'month'), {
        from: '2028-02-01',
        to: '2028-02-29',
    });
});

test('groupSpan: أسبوع يمتد 7 أيام من يوم بدايته', () => {
    assert.deepEqual(groupSpan('2026-12-07', 'week'), {
        from: '2026-12-07',
        to: '2026-12-13',
    });
});

test('نقرة أسبوع في مخطط التدفق ترسل from/to بدل date', () => {
    const q = buildDrillQuery(
        { kind: DRILL_KINDS.day, date: '2026-12-07', granularity: 'week' },
        { range: 'custom', from: '2026-12-01', to: '2026-12-31' }
    );
    /* نطاق الفترة الأوسع يظل مرجعًا — لكن نطاق الأسبوع أضيق فيُعتمد */
    assert.equal(q.from, '2026-12-07');
    assert.equal(q.to, '2026-12-13');
    assert.equal(q.date, undefined);
});

test('عنوان النقر يتمايز: يوم / أسبوع / شهر', () => {
    assert.equal(
        drillTitle({ kind: DRILL_KINDS.day, date: '2026-12-12' }),
        'معاملات 12 دجن 2026'
    );
    assert.equal(
        drillTitle({ kind: DRILL_KINDS.day, date: '2026-12-07', granularity: 'week' }),
        'معاملات أسبوع 7 دجن 2026'
    );
    assert.equal(
        drillTitle({ kind: DRILL_KINDS.day, date: '2026-12-01', granularity: 'month' }),
        'معاملات شهر 1 دجن 2026'
    );
});

/* ── انحدار الانهيار null: أول نقرة كانت تكسر الصفحة قبل وصول الرد ── */

test('drillSummaryRows: null أثناء التحميل لا يكسر — يعيد [] (انحدار)', () => {
    assert.deepEqual(drillSummaryRows(null), []);
    assert.deepEqual(drillSummaryRows(undefined), []);
    /* تفكيك Drawer يمرر كائنًا فارغًا — نفس النتيجة */
    assert.deepEqual(drillSummaryRows({}), []);
});

test('drillSubtitle: null للميتا لا يكسر — يوم يعرض نصه بلا اعتماد عليها', () => {
    assert.equal(drillSubtitle({ kind: DRILL_KINDS.day, date: '2026-12-12' }, null),
        'كل حركات هذا اليوم — دخلًا ومصروفًا');
    /* فئة بلا ميتا: لا period_label فلا نص ثانوي */
    assert.equal(drillSubtitle({ kind: DRILL_KINDS.category }, null), '');
});

/* ── نقرة «حسب الفئة»: فئة + فترة معاً (عمود مكدس) ── */

test('buildDrillQuery: فئة + أسبوع = فئة ونطاق الأسبوع معاً', () => {
    const q = buildDrillQuery(
        {
            kind: DRILL_KINDS.category,
            categoryId: 7,
            date: '2026-12-07',
            granularity: 'week',
        },
        { range: 'month' }
    );
    assert.equal(q.category, 7);
    assert.equal(q.type, 'expense');
    assert.equal(q.from, '2026-12-07');
    assert.equal(q.to, '2026-12-13');
    /* نطاق النقرة أضيق — لا توسيع بفترة الرسم */
    assert.equal(q.range, 'month');
});

test('buildDrillQuery: فئة بلا فترة = سلوك دونات الفئات كما كان', () => {
    const q = buildDrillQuery(
        { kind: DRILL_KINDS.category, categoryId: 'none' },
        { range: 'month' }
    );
    assert.equal(q.category, 'none');
    assert.equal(q.type, 'expense');
    assert.equal(q.date, undefined);
    assert.equal(q.from, undefined);
});

test('buildTransactionsHref: فئة داخل أسبوع تحمل الفلترين معاً', () => {
    const href = buildTransactionsHref(
        {
            kind: DRILL_KINDS.category,
            categoryId: 7,
            date: '2026-12-07',
            granularity: 'week',
        },
        {}
    );
    assert.ok(href.includes('category=7'));
    assert.ok(href.includes('from=2026-12-07'));
    assert.ok(href.includes('to=2026-12-13'));
});

test('drillTitle: فئة داخل فترة تظهر الاثنين معاً', () => {
    assert.equal(
        drillTitle({ kind: DRILL_KINDS.category, categoryName: 'قهوة', date: '2026-12-07' }),
        'قهوة — 7 دجن 2026'
    );
    assert.equal(drillTitle({ kind: DRILL_KINDS.category, categoryName: 'قهوة' }),
        'فئة: قهوة');
});
