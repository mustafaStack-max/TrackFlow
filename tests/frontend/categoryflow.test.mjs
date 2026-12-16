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

const { bucketCategorySeries } = await import(
  '../../resources/js/shared/lib/analytics/bucket.js'
);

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
