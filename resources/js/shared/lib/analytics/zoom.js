/**
 * ★ تكبير محاور المخطط — نافذة X (فهرس بداية/نهاية) + مجال Y.
 *
 * التصميم:
 *  X — نافذة [start, end) فوق نقاط البيانات (default start=0, end=len).
 *  Y — مجال [min, max] مُحسب من النقاط المرئية فقط + هوامش نسبية.
 *
 * المدخلات:
 *  عجلة/قُرص لوحة اللمس فوق الرسم → زوم X (تثبيت النقطة تحت المؤشر)
 *  Shift + عجلة → زوم Y
 *  أزرار −/+/↺ → للجوال (لا اعتماد على العجلة إطلاقًا)
 *
 * ★ المعايرة (دروس التجربة الحية): القفزة الثابتة (25% لكل حدث عجلة)
 * كانت قفزات هائلة لا تُضبط — العجلة ترسل تيارات أحداث لا حدثًا واحدًا.
 * الآن «النوتشة» الواحدة = 6% فقط من المدى، وamount يراكم النوتشات
 * (حدثان متتاليان بمقدار 1 = زوم بمقدار نوتشتين) — يُدمج في إطار
 * رسم واحد فلا تتراكم مئات الأحداث في قفزة واحدة.
 *
 * ★ النافذة تبقى أعدادًا عشرية (float) طوال الزوم: التقريب لأعداد
 * صحيحة يُطبّق فقط عند العرض (slice). هذا يحفظ نقطة التثبيت تحت
 * المؤشر بدقة تامة — التقريب المبكر كان يراكم انزلاقًا يزحف بالرسم
 * نحو حافة البيانات عند الزوم المتكرر، ويتوقف قبل حدّ العمق الأدنى.
 */

export const ZOOM_LIMITS = {
  /** أقل عدد نقاط تبقى ظاهرة بعد أقصى تكبير X */
  minWindowPoints: 6,
  /** خطوة النوتشة الواحدة — 6% من المدى: ناعمة وتُضبط بدقة */
  notchStep: 0.06,
  /** خطوة أزرار الجوال — نوتشتان معًا كي يُحسّ الأثر بضغطة واحدة */
  buttonNotches: 2,
  /** هامش Y أعلى/أسفل من قيم النقاط المرئية */
  yPadding: 0.12,
  /** حد أدنى لعرض Y كي لا ينهار المجال لقيمة واحدة متطابقة */
  yMinSpan: 1,
};

/** قصّ النافذة للحدود [0, len] وضمان حد أدنى من النقاط الظاهرة. */
export function clampWindow(start, end, total) {
  const len = Number(total) || 0;
  const minPts = Math.min(ZOOM_LIMITS.minWindowPoints, len);

  const s0 = Number(start) || 0;
  const e0 = Number(end) || 0;

  const s = Math.max(0, Math.min(s0, len - minPts));
  const e = Math.max(s + minPts, Math.min(e0, len));

  return { start: s, end: e };
}

/**
 * هل النافذة هي كل البيانات؟ (لا حالة تكبير للX)
 * يقارن بالقيم المعروضة (المقرّبة) — ما يراه المستخدم هو الحكم.
 */
export function isFullWindow(win, total) {
  if (!win) return true;
  const len = Number(total) || 0;
  return Math.round(Number(win.start)) <= 0 && Math.round(Number(win.end)) >= len;
}

/** معامل النوتشات: مقدار amount من النوتشات → معامل تغيير المدى. */
export function notchFactor(amount) {
  const n = Number(amount) || 0;
  /* التكبير يقلّص المدى، والخروج يوسّعه بنفس النسبة (متمّم متناظر) */
  return Math.pow(1 - ZOOM_LIMITS.notchStep, n);
}

/**
 * زوم X بمقدار نوتشات حول مرساة: anchor نسبة [0..1] لموضع المؤشر
 * داخل الرسم — النقطة تحت المؤشر تبقى تحت المؤشر بعد الزوم.
 * amount>0 تكبير (تضييق النافذة)، amount<0 تبعيد (توسيعها).
 */
export function zoomXWindow(current, total, amount, anchorAt = 0.5) {
  const len = Number(total) || 0;
  if (!len) return { start: 0, end: 0 };

  const { start, end } = clampWindow(
    current?.start ?? 0,
    current?.end ?? len,
    len
  );

  const span = end - start;
  const n = Number(amount) || 0;
  /* notchFactor(سالب) توسّع ذاتيًا (0.94^سالب > 1) — قسمة إضافية
     كانت تقلّص الخروج بدل توسيعه (انقلاب مزدوج) */
  const factor = notchFactor(n);

  /* المرساة 0 فالسة بطبيعتها (falsy) — نفرّق بين 0 الحقيقية وغير الممررة */
  const anchorRaw = Number(anchorAt);
  const anchor = Number.isFinite(anchorRaw) ? Math.max(0, Math.min(1, anchorRaw)) : 0.5;
  const newSpan = Math.max(
    Math.min(ZOOM_LIMITS.minWindowPoints, len),
    span * factor
  );

  /* عند حدّ العمق (تكبير ولا مدى أضيق متاح) → تجميد في المكان بلا انزلاق.
     الخروج لا يجمّد أبدًا — توسيع المدى مشروع دائمًا حتى الكامل. */
  if (n > 0 && newSpan >= span) return { start, end };

  /* النقطة تحت المؤشر تبقى تحت المؤشر: تحرك البداية بنفس نسبة المدى */
  const anchorPoint = start + span * anchor;
  let newStart = anchorPoint - newSpan * anchor;
  let newEnd = newStart + newSpan;

  if (newStart < 0) {
    newStart = 0;
    /* عند التثبيت على البداية: التوسيع يمتد من الحافة بعيدًا عنها
       (ليس newSpan الذي يعيد نفس المدى عند مرساة الحافة!) */
    newEnd = anchor === 0 ? Math.min(len, start + newSpan) : newSpan;
  }
  if (newEnd > len) {
    newEnd = len;
    newStart = anchor === 1 ? Math.max(0, end - newSpan) : Math.max(0, len - newSpan);
  }

  return clampWindow(newStart, newEnd, len);
}

/** زوم X بالأزرار — نوتشتان دفعة واحدة (تُحسّ بضغطة، لا زوم بطيء مرهق). */
export function zoomXWindowButton(current, total, direction) {
  const amount = direction >= 0 ? ZOOM_LIMITS.buttonNotches : -ZOOM_LIMITS.buttonNotches;
  return zoomXWindow(current, total, amount, 0.5);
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
 * زوم Y بمقدار نوتشات حول مركز المجال الحالي — يقلّص المدى عند
 * التكبير. الخروج يعيد auto (النطاق الطبيعي): حدّ الخروج = إلغاء
 * الزوم اليدوي كليًا — لا «زوم سلبي» تحت بيانات المستخدم.
 */
export function zoomYDomain(current, amount, autoDomain) {
  const n = Number(amount) || 0;

  /* خروج → عد للـ auto الكامل */
  if (n <= 0) return null;

  const base = current && Number.isFinite(current.min) && Number.isFinite(current.max)
    ? current
    : autoDomain && Number.isFinite(autoDomain.min) && Number.isFinite(autoDomain.max)
      ? autoDomain
      : { min: 0, max: 100 };

  const span = base.max - base.min;
  const newSpan = Math.max(ZOOM_LIMITS.yMinSpan, span * notchFactor(n));
  const mid = (base.max + base.min) / 2;

  return {
    min: Math.round((mid - newSpan / 2) * 100) / 100,
    max: Math.round((mid + newSpan / 2) * 100) / 100,
  };
}

/** وصف حالة الزوم لعرضها للمستخدم («12 من 30 فترة ظاهرة»). */
export function zoomStatus(window, total) {
  const len = Number(total) || 0;
  if (!len) return null;

  const { start, end } = clampWindow(window?.start ?? 0, window?.end ?? len, len);

  if (isFullWindow({ start, end }, len)) return null;

  return {
    visible: Math.round(end) - Math.round(start),
    total: len,
    fromLabel: null,
    toLabel: null,
  };
}
