/**
 * ★ تكبير محاور المخطط — نافذة X (فهرس بداية/نهاية) + مجال Y.
 *
 * المشكلة: الزوم الوحيد المتاح كان زوم المتصفح العام (Ctrl+عجلة/قرص لوحة
 * اللمس) الذي يكبر الصفحة كلها ولا يضيف أي وضوح للمخطط نفسه. هنا زوم
 * داخلي خاص بالمخطط على محوريه.
 *
 * التصميم:
 *  X — نافذة [start, end) فوق نقاط البيانات (default start=0, end=len).
 *  Y — مجال [min, max] مُحسب من النقاط المرئية فقط + هوامش نسبية.
 *
 * المدخلات:
 *  عجلة/قُرص لوحة اللمس فوق الرسم → زوم X (تثبيت النقطة تحت المؤشر)
 *  Shift + عجلة → زوم Y
 *  أزرار −/+/↺ → للجوال (لا اعتماد على العجلة إطلاقًا)
 */

export const ZOOM_LIMITS = {
  /** أقل عدد نقاط تبقى ظاهرة بعد أقصى تكبير X */
  minWindowPoints: 6,
  /** حصة النافذة عند زر الدخول للتكبير (الربع) */
  zoomInFactor: 0.25,
  /** حصة النافذة عند زر الخروج (الضعف بحدّ البيانات كاملة) */
  zoomOutFactor: 2,
  /** هامش Y أعلى/أسفل من قيم النقاط المرئية */
  yPadding: 0.12,
  /** حد أدنى لعرض Y كي لا ينهار المجال لقيمة واحدة متطابقة */
  yMinSpan: 1,
};

/** قصّ النافذة للحدود [0, len] وضمان حد أدنى من النقاط الظاهرة. */
export function clampWindow(start, end, total) {
  const len = Number(total) || 0;
  const minPts = Math.min(ZOOM_LIMITS.minWindowPoints, len);

  let s = Math.round(Number(start) || 0);
  let e = Math.round(Number(end) || 0);

  s = Math.max(0, Math.min(s, len - minPts));
  e = Math.max(s + minPts, Math.min(e, len));
  e = Math.max(e, s + minPts);

  return { start: s, end: e };
}

/** هل النافذة هي كل البيانات؟ (لا حالة تكبير للX) */
export function isFullWindow(win, total) {
  if (!win) return true;
  return Number(win.start) === 0 && Number(win.end) >= (Number(total) || 0);
}

/**
 * زوم X حول مرساة: anchor نسبة [0..1] لموضع المؤشر داخل الرسم.
 * anchorAt=0 يوسّع من البداية، 0.5 من المنتصف (نقطة التثبيت المعتادة).
 */
export function zoomXWindow(current, total, direction, anchorAt = 0.5) {
  const len = Number(total) || 0;
  if (!len) return { start: 0, end: 0 };

  const { start, end } = clampWindow(
    current?.start ?? 0,
    current?.end ?? len,
    len
  );

  const span = end - start;
  const factor = direction > 0 ? 1 / (1 + ZOOM_LIMITS.zoomInFactor) : 1 + ZOOM_LIMITS.zoomOutFactor;

  /* المرساة 0 فالسة بطبيعتها (falsy) — نفرّق بين 0 الحقيقية وغير الممررة */
  const anchorRaw = Number(anchorAt);
  const anchor = Number.isFinite(anchorRaw) ? Math.max(0, Math.min(1, anchorRaw)) : 0.5;
  const newSpan = Math.max(
    Math.min(ZOOM_LIMITS.minWindowPoints, len),
    Math.round(span * factor)
  );

  /* النقطة تحت المؤشر تبقى تحت المؤشر: تحرك البداية بنفس نسبة تقليص المدى */
  const anchorPoint = start + span * anchor;
  let newStart = anchorPoint - newSpan * anchor;
  let newEnd = newStart + newSpan;

  if (newStart < 0) {
    newStart = 0;
    newEnd = newSpan;
  }
  if (newEnd > len) {
    newEnd = len;
    newStart = Math.max(0, len - newSpan);
  }

  return clampWindow(newStart, newEnd, len);
}

/** زوم X بالأزرار — دخول للنافذة (¼) أو خروج (×2 حتى الكامل). */
export function zoomXWindowButton(current, total, direction) {
  return zoomXWindow(current, total, direction, 0.5);
}

/**
 * مجال Y من نقاط النافذة المرئية — يُحسب فوق القيم الحقيقية
 * (دخل/مصروف/صافي) لا التوقعات كي لا يتضخم المجال بخيالات المستقبل.
 */
export function computeYDomain(slices, keys = ['income', 'expense', 'net']) {
  const rows = Array.isArray(slices) ? slices : [];
  const minPts = rows.length;

  let lo = Infinity;
  let hi = -Infinity;

  rows.forEach((r) => {
    keys.forEach((k) => {
      const v = Number(r?.[k]);
      if (Number.isFinite(v)) {
        if (v < lo) lo = v;
        if (v > hi) hi = v;
      }
    });
  });

  if (!Number.isFinite(lo) || !Number.isFinite(hi)) {
    return { min: 0, max: 'auto' };
  }

  const pad = Math.max((hi - lo) * ZOOM_LIMITS.yPadding, 0);
  const minSpan = ZOOM_LIMITS.yMinSpan;
  lo -= pad;
  hi += pad;

  /* قيم متقاربة/متطابقة → حد أدنى للمجال كي لا ينهار الرسم */
  if (hi - lo < minSpan) {
    const mid = (hi + lo) / 2;
    lo = mid - minSpan / 2;
    hi = mid + minSpan / 2;
  }

  return {
    min: Math.round(lo * 100) / 100,
    max: Math.round(hi * 100) / 100,
    hasData: minPts > 0,
  };
}

/**
 * زوم Y حول المركز: يقلّص المجال عند التكبير ويوسّعه حتى يعود auto
 * (حدّ الخروج = إلغاء الزوم اليدوي كليًا).
 */
export function zoomYDomain(current, direction, autoDomain) {
  const base = current && Number.isFinite(current.min) && Number.isFinite(current.max)
    ? current
    : autoDomain && Number.isFinite(autoDomain.min) && Number.isFinite(autoDomain.max)
      ? autoDomain
      : { min: 0, max: 100 };

  if (direction <= 0) {
    /* خروج → عد للـ auto الكامل */
    return null;
  }

  const span = base.max - base.min;
  const factor = 1 / (1 + ZOOM_LIMITS.zoomInFactor);
  const newSpan = Math.max(ZOOM_LIMITS.yMinSpan, span * factor);
  const mid = (base.max + base.min) / 2;

  return {
    min: Math.round((mid - newSpan / 2) * 100) / 100,
    max: Math.round((mid + newSpan / 2) * 100) / 100,
  };
}

/** أثر وصف حالة الزوم لعرضها للمستخدم («3 من 30 فترة ظاهرة»). */
export function zoomStatus(window, total) {
  const len = Number(total) || 0;
  if (!len) return null;

  const { start, end } = clampWindow(window?.start ?? 0, window?.end ?? len, len);

  if (start === 0 && end >= len) return null;

  return {
    visible: end - start,
    total: len,
    fromLabel: null,
    toLabel: null,
  };
}
