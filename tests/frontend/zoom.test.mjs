import test from 'node:test';
import assert from 'node:assert/strict';

import {
  ZOOM_LIMITS,
  clampWindow,
  isFullWindow,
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

/* ── زوم X ── */

test('zoomXWindow: تكبير يحافظ على المرساة (المركز افتراضيًا)', () => {
    /* نافذة كاملة 100 نقطة، تكبير — المدى يقل والمرساة 0.5 = نقطة 50 تبقى */
    const w = zoomXWindow(null, 100, 1, 0.5);
    assert.equal(w.end - w.start, 80);
    assert.ok(w.start <= 50 && 50 <= w.end, 'نقطة المركز تبقى داخل النافذة');
});

test('zoomXWindow: مرساة الحافة تثبّت الحافة', () => {
    /* مرساة 0 = البداية — التكبير من البداية لا يحرك start */
    const w = zoomXWindow(null, 100, 1, 0);
    assert.equal(w.start, 0);
    assert.equal(w.end, 80);
});

test('zoomXWindow: تكرار التكبير يتوقف عند الحد الأدنى (6 نقاط)', () => {
    let w = null;
    for (let i = 0; i < 12; i++) {
        w = zoomXWindow(w, 30, 1, 0.5);
    }
    assert.equal(w.end - w.start, 6, 'لا يمكن النزول تحت 6 نقاط');
});

test('zoomXWindow: الخروج يعود للنافذة الكاملة', () => {
    const in1 = zoomXWindow(null, 40, 1, 0.5);
    const out1 = zoomXWindow(in1, 40, -1, 0.5);
    assert.equal(out1.end - out1.start, 40, 'العودة للكامل بعد دخول واحدة');
    assert.equal(out1.start, 0);
    assert.equal(out1.end, 40);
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

test('zoomYDomain: تكبير يقلّص المجال حول المركز', () => {
    const z = zoomYDomain({ min: 0, max: 100 }, 1);
    assert.equal(z.max - z.min, 80);
    assert.equal(z.min, 10);
    assert.equal(z.max, 90);
});

test('zoomYDomain: الخروج يعيد auto (null)', () => {
    assert.equal(zoomYDomain({ min: 10, max: 90 }, -1), null);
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

/* ── أزرار الجوال ── */

test('zoomXWindowButton: دخول للربع، خروج للضعف حتى الكامل', () => {
    const in1 = zoomXWindowButton(null, 40, 1);
    assert.equal(in1.end - in1.start, 32, '80% من الكامل (factor 1/1.25)');
    const out = zoomXWindowButton(in1, 40, -1);
    assert.equal(out.end - out.start, 40, 'العودة للكامل');
});
