/**
 * ★ اختبارات تجميع سلسلة إنفاق الفئات حسب الدقة (node --test).
 * تشغيل: npm test
 *
 * bucket.js يستورد عبر alias «@/» الخاص بـ Vite، لذا نستخدم
 * customisation hooks لتعليم Node حلّه إلى resources/js مباشرة.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

// تعليم Node حل @/ → ./resources/js/
register('./alias-loader.mjs', import.meta.url);

const {
  bucketCategorySeries,
  soloSelection,
  groupMinorCategories,
  buildWaterfall,
  OTHER_KEY,
} = await import('../../resources/js/shared/lib/analytics/bucket.js');

/* ── تجميع شهري ── */

test('تجميع شهري: يجمع كل نقاط الشهر في نقطة واحدة لكل فئة', () => {
  const pts = [
    { date: '2026-01-05', expense: 10, cat_1: 6, cat_2: 4 },
    { date: '2026-01-20', expense: 20, cat_1: 12, cat_2: 8 },
    { date: '2026-02-08', expense: 5, cat_1: 5 },
  ];

  const out = bucketCategorySeries(pts, 'month');

  assert.equal(out.length, 2);

  const jan = out[0];
  assert.equal(jan.cat_1, 18); // 6 + 12
  assert.equal(jan.cat_2, 12); // 4 + 8
  assert.equal(jan.expense, 30);

  const feb = out[1];
  assert.equal(feb.cat_1, 5);
  assert.equal(feb.cat_2, undefined); // فئة غائبة تبقى غائبة
  assert.equal(feb.expense, 5);
});

/* ── تجميع أسبوعي ── */

test('تجميع أسبوعي: أسبوعان مختلفان → نقطتان', () => {
  // 2026-01-05 اثنين (بداية أسبوع) و 2026-01-07 أربعاء نفس الأسبوع، ثم 2026-01-14 أسبوع لاحق
  const pts = [
    { date: '2026-01-05', expense: 8, cat_1: 8 },
    { date: '2026-01-07', expense: 2, cat_2: 2 },
    { date: '2026-01-14', expense: 4, cat_1: 4 },
  ];

  const out = bucketCategorySeries(pts, 'week');

  assert.equal(out.length, 2);
  assert.equal(out[0].cat_1, 8);
  assert.equal(out[0].cat_2, 2);
  assert.equal(out[1].cat_1, 4);
});

/* ── نصف شهري ── */

test('نصف شهري: النصف الأول والثاني من الشهر ينفصلان', () => {
  const pts = [
    { date: '2026-03-01', expense: 3, cat_1: 3 },
    { date: '2026-03-15', expense: 7, cat_1: 7 },
    { date: '2026-03-16', expense: 1, cat_2: 1 },
  ];

  const out = bucketCategorySeries(pts, '15d');

  assert.equal(out.length, 2);
  assert.equal(out[0].cat_1, 10); // 3 + 7 (كلاهما ≤ 15)
  assert.equal(out[1].cat_2, 1);
});

/* ── سنوي ── */

test('تجميع سنوي: سنة كاملة في نقطة واحدة', () => {
  const pts = [
    { date: '2026-03-01', expense: 4, cat_1: 4 },
    { date: '2026-07-20', expense: 6, cat_1: 6 },
  ];

  const out = bucketCategorySeries(pts, 'year');

  assert.equal(out.length, 1);
  assert.equal(out[0].cat_1, 10);
  assert.equal(out[0].expense, 10);
});

/* ── الحالات الحدية ── */

test('دقة يومية تمرر النقاط كما هي مع تسمية فقط', () => {
  const pts = [{ date: '2026-03-01', expense: 5, cat_1: 5 }];

  const out = bucketCategorySeries(pts, 'day');

  assert.equal(out.length, 1);
  assert.equal(out[0].cat_1, 5);
  assert.equal(out[0].label, '1/3');
});

test('سلسلة فارغة ترجع مصفوفة فارغة', () => {
  assert.deepEqual(bucketCategorySeries([], 'month'), []);
});

/* ── ★ العزل: نقرة واحدة تعرض فئة وحدها ── */

test('العزل: نقرة على فئة بلا عزل سابق → تعزلها فورًا', () => {
  assert.equal(soloSelection(null, 3, [1, 2, 3]), 3);
});

test('العزل: نقرة على فئة أخرى أثناء عزل → يبدّل العزل إليها', () => {
  assert.equal(soloSelection(1, 2, [1, 2, 3]), 2);
});

test('العزل: نقرة على الفئة المعزولة نفسها → يلغي العزل (الكل)', () => {
  assert.equal(soloSelection(2, 2, [1, 2, 3]), null);
});

test('العزل: مدخلات غير صالحة تبقى آمنة', () => {
  assert.equal(soloSelection(null, null, [1, 2]), null);
  assert.equal(soloSelection(1, undefined, [1, 2]), null);
});

/* ── ★ تجميع الفئات الهامشية في «أخرى» ── */

const cats6 = [1, 2, 3, 4, 5, 6].map((id) => ({ id, name: `ف${id}`, total: 100 - id }));
const pts6 = [
  { date: '2026-03-01', expense: 21, cat_1: 10, cat_2: 5, cat_3: 3, cat_4: 2, cat_5: 1, cat_6: 0 },
];

test('أعلى N: عدد فئات ≤ N يبقى كما هو بلا «أخرى»', () => {
  const cats3 = [1, 2, 3].map((id) => ({ id, name: `ف${id}`, total: 30 - id }));
  const { top, other, grouped } = groupMinorCategories(cats3, pts6, 5);

  assert.equal(other, null);
  assert.equal(top.length, 3);
  assert.equal(grouped.length, 3);
});

test('أعلى N: 6 فئات → أعلى 5 + «أخرى» تجمع السادسة', () => {
  const { top, other, grouped } = groupMinorCategories(cats6, pts6, 5);

  assert.equal(top.length, 5);
  assert.equal(other.name, 'أخرى (1)');
  assert.equal(other.total, 100 - 6); // مجموع الفئة السادسة

  const p = grouped[0];
  assert.equal(p.cat_1, 10); // أعلى الفئات كما هي
  assert.equal(p.cat_6, undefined); // الصغيرة حُذفت مفاتيحها الفردية
  assert.equal(p.cat_other, 0); // مجموعها (صفر هنا)
});

test('«أخرى» تُجمع في bucketCategorySeries كأي فئة (تكامل الدالتين)', () => {
  const pts2 = [
    { date: '2026-01-05', expense: 13, cat_1: 5, cat_4: 2, cat_5: 1, cat_6: 4 },
    { date: '2026-01-20', expense: 8, cat_1: 5, cat_4: 3 },
  ];
  const { grouped } = groupMinorCategories(cats6, pts2, 3);

  const out = bucketCategorySeries(grouped, 'month');

  assert.equal(out.length, 1);
  assert.equal(out[0].cat_1, 10); // فئة أعلى تبقى مفردة: 5 + 5
  assert.equal(out[0].cat_4, undefined); // الهامشية حُذف مفتاحها الفردية
  assert.equal(out[0].cat_other, 10); // (2+1+4) + 3 = 10 مجمعة في «أخرى»
});

test('OTHER_KEY ثابت «other» — مفتاح cat_other معروف', () => {
  assert.equal(OTHER_KEY, 'other');
});

/* ── ★ مبيان الشلال: لماذا تغيّر صرفك؟ ── */

const wfCats = [
  { id: 1, name: 'مطاعم', diff: 300, direction: 'up' },
  { id: 2, name: 'نقل', diff: -100, direction: 'down' },
  { id: 3, name: 'تسوق', diff: 50, direction: 'up' },
];

test('الشلال: السابق → مساهمات → الحالي، المؤشر يتسلسل صحيحًا', () => {
  const wf = buildWaterfall(wfCats, 1000, 1250);

  assert.equal(wf.points.length, 3);
  assert.equal(wf.previousTotal, 1000);
  assert.equal(wf.currentTotal, 1250);

  // مطاعم: من 1000 إلى 1300
  assert.equal(wf.points[0].start, 1000);
  assert.equal(wf.points[0].end, 1300);
  assert.equal(wf.points[0].delta, 300);

  // نقل: من 1300 إلى 1200 (انخفاض)
  assert.equal(wf.points[1].start, 1300);
  assert.equal(wf.points[1].end, 1200);
  assert.equal(wf.points[1].delta, -100);

  // تسوق: من 1200 إلى 1250 — النهاية تطابق الحالي
  assert.equal(wf.points[2].end, 1250);
});

test('الشلال: يرتب حسب |المساهمة| تنازليًا — الأكبر أولًا', () => {
  const wf = buildWaterfall(wfCats, 1000, 1250);

  assert.equal(wf.points[0].name, 'مطاعم'); // 300
  assert.equal(wf.points[1].name, 'نقل'); // -100
  assert.equal(wf.points[2].name, 'تسوق'); // 50
});

test('الشلال: تجميع الفئات الهامشية في «أخرى»', () => {
  const many = [
    ...wfCats,
    { id: 4, name: 'قهوة', diff: 10, direction: 'up' },
    { id: 5, name: 'بقالة', diff: -5, direction: 'down' },
  ];
  // إجمالي التغير: 300-100+50+10-5 = 255

  const wf = buildWaterfall(many, 1000, 1255, 3);

  assert.equal(wf.points.length, 4); // 3 أعلى + أخرى
  const other = wf.points[3];

  assert.equal(other.id, OTHER_KEY);
  assert.equal(other.delta, 5); // 10 - 5
  assert.equal(other.name, 'أخرى (2)');
});

test('الشلال: فئات بلا فرق أو مدخلات فارغة → نقاط فارغة آمنة', () => {
  assert.equal(buildWaterfall([], 0, 0).points.length, 0);

  const zeroCats = [
    { id: 1, name: 'س', diff: 0, direction: 'stable' },
    { id: 2, name: 'ص', diff: 0.001, direction: 'stable' },
  ];

  assert.equal(buildWaterfall(zeroCats, 500, 500).points.length, 0);
});
