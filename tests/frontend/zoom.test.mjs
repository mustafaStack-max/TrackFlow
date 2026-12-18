import test from 'node:test';
import assert from 'node:assert/strict';

import {
  ZOOM_LIMITS,
  clampWindow,
  isFullWindow,
  notchFactor,
  zoomXWindow,
  zoomXWindowButton,
  computeYDomain,
  zoomYDomain,
  zoomStatus,
} from '../../resources/js/shared/lib/analytics/zoom.js';

/* ── قصّ النافذة ── */

test('clampWindow: قصّ خارج الحدود + حد أدنى للنقاط الظاهرة', () => {
    /* خارج من الجهتين */
    assert.deepEqual(clampWindow(-5, 200, 30), { start: 0, end: 30 });
    /* نافذة أصغر من الحد الأدنى → يُوسّع قسرًا */
    assert.deepEqual(clampWindow(10, 12, 30), { start: 10, end: 16 });
    /* نافذة صحيحة كما هي */
    assert.deepEqual(clampWindow(4, 20, 30), { start: 4, end: 20 });
    /* بيانات أقل من الحد الأدنى → كل البيانات */
    assert.deepEqual(clampWindow(0, 3, 4), { start: 0, end: 4 });
});

test('isFullWindow: null أو نافذة تغطي الكل', () => {
    assert.equal(isFullWindow(null, 10), true);
    assert.equal(isFullWindow({ start: 0, end: 10 }, 10), true);
    assert.equal(isFullWindow({ start: 2, end: 8 }, 10), false);
});

/* ── معايرة النوتشة ── */

test('notchFactor: النوتشة الواحدة = 6% فقط (ناعمة وقابلة للضبط)', () => {
    const one = notchFactor(1);
    assert.ok(Math.abs(one - 0.94) < 1e-12, `6% تقليل: ${one}`);
    /* نوتشتان متتاليتان = نوتشة مركبة (تراكم مضاعف لا جمع خطي) */
    assert.ok(Math.abs(notchFactor(2) - 0.94 * 0.94) < 1e-12);
    /* الصفر = لا تغيير */
    assert.equal(notchFactor(0), 1);
});

/* ── زوم X ── */

test('zoomXWindow: نوتشة واحدة تُغيّر المدى 6% فقط حول المرساة', () => {
    /* 100 نقطة، نوتشة واحدة، مرساة المركز: المدى 94 نقطة (float) */
    const w = zoomXWindow(null, 100, 1, 0.5);
    assert.equal(Math.round(w.end - w.start), 94, 'نوتشة = 6% تقريبًا');
    assert.ok(w.start <= 50 && 50 <= w.end, 'نقطة المركز تبقى داخل النافذة');
});

test('zoomXWindow: نوتشتان متتاليتان = زوم مضاعف لا قفزتان منفصلتان', () => {
    const one = zoomXWindow(null, 100, 1, 0.5);
    const two = zoomXWindow(one, 100, 1, 0.5);
    /* النتيجة نفسها كنوتشتين في استدعاء واحد — جوهر التراكم */
    const merged = zoomXWindow(null, 100, 2, 0.5);
    assert.equal(two.end - two.start, merged.end - merged.start);
});

test('zoomXWindow: مرساة الحافة تثبّت الحافة (المرساة 0 فالسة بطبيعتها)', () => {
    const w = zoomXWindow(null, 100, 1, 0);
    assert.equal(w.start, 0);
    assert.equal(Math.round(w.end), 94);
});

test('zoomXWindow: الزوم المتكرر يصل الحد 6 بلا انزلاق نحو الحافة', () => {
    let w = null;
    let prevStart = null;
    for (let i = 0; i < 40; i++) {
        const prev = w;
        w = zoomXWindow(w, 30, 1, 0.5);
        if (prev && w.start === prev.start && w.end === prev.end) {
            prevStart = w.start; /* تجمّد — الحد الأقصى */
            break;
        }
    }
    /* بلوغ الحد الأدنى بدقة (لا توقف مبكر عند 8 كما في التقريب المبكر) */
    assert.equal(w.end - w.start, 6, 'الوصول لحدّ 6 نقاط بالضبط');
    /* لا انزلاق: النافذة تجمدت حول المنتصف (± 3) لا زحفت لحافة البيانات */
    assert.ok(Math.abs(w.start - 12) <= 0.01, `تجمّد في المكان: start=${w.start}`);
    assert.equal(prevStart, w.start);
});

test('zoomXWindow: الخروج يوسّع حتى الكامل ثم يتجمد (لا توسيع زائد)', () => {
    let w = zoomXWindow(null, 40, 1, 0.5);
    for (let i = 0; i < 12; i++) {
        w = zoomXWindow(w, 40, -1, 0.5);
    }
    assert.equal(Math.round(w.end), 40);
    assert.equal(Math.round(w.start), 0);
});

/* ── أزرار الجوال ── */

test('zoomXWindowButton: ضغطة = نوتشتان (تُحسّ بضغطة واحدة)', () => {
    const w = zoomXWindowButton(null, 100, 1);
    const expect = zoomXWindow(null, 100, ZOOM_LIMITS.buttonNotches, 0.5);
    assert.deepEqual(w, expect);
    /* 0.94² = 0.8836 → نوتشتان من 100 = 88.36 (float) */
    assert.equal((w.end - w.start).toFixed(2), '88.36', 'نوتشتان من 100 → 88.36');
});

/* ── مجال Y ── */

test('computeYDomain: من نقاط مرئية مع هوامش', () => {
    const d = computeYDomain([
        { income: 100, expense: 40, net: 60 },
        { income: 200, expense: 90, net: 110 },
    ]);
    assert.equal(d.min, 20.8);   // 40 − 12% هامش (الحد الأدنى للقيم)
    assert.equal(d.max, 219.2);  // 200 + 12%
    assert.equal(d.hasData, true);
});

test('computeYDomain: لا نقاط → auto', () => {
    const d = computeYDomain([]);
    assert.deepEqual(d, { min: 0, max: 'auto' });
});

test('computeYDomain: قيم متطابقة → حد أدنى للمجال', () => {
    const d = computeYDomain([{ income: 50, expense: 50, net: 50 }]);
    assert.equal(d.max - d.min, 1, 'لا ينهار المجال لقيمة واحدة');
});

test('zoomYDomain: نوتشة واحدة تقلّص المجال 6% حول المركز', () => {
    const z = zoomYDomain({ min: 0, max: 100 }, 1);
    /* 100 × 0.94 = 94 → المجال 94 حول المنتصف 50 */
    assert.equal(z.max - z.min, 94);
    assert.equal(z.min, 3);
    assert.equal(z.max, 97);
});

test('zoomYDomain: الخروج (amount ≤ 0) يعيد auto (null)', () => {
    assert.equal(zoomYDomain({ min: 10, max: 90 }, -1), null);
    assert.equal(zoomYDomain({ min: 10, max: 90 }, 0), null);
});

/* ── حالة الزوم ── */

test('zoomStatus: كامل = null، وإلا عدد مرئي/كلي', () => {
    assert.equal(zoomStatus(null, 30), null);
    assert.equal(zoomStatus({ start: 0, end: 30 }, 30), null);
    const s = zoomStatus({ start: 5, end: 17 }, 30);
    assert.equal(s.visible, 12);
    assert.equal(s.total, 30);
});

test('zoomStatus: نافذة خارج الحدود تُقص أولًا', () => {
    const s = zoomStatus({ start: 25, end: 99 }, 30);
    assert.equal(s.visible, 6);
    assert.equal(s.total, 30);
});
