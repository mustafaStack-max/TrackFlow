/**
 * ★ مساعدات عرض الالتزامات المتكررة (خطة v3 §11) — نقية بلا أي
 * استيراد ليعمل عليها node --test مباشرة.
 *
 * حدود مسؤولية هذا الملف (مقصودة):
 * - تسميات عربية + منطق عرض صغير (تسمية العد التنازلي، المكافئ
 *   الشهري التقريبي، بوابات الأزرار).
 * - NO date recurrence math هنا: المواعيد تأتي من recurring.preview
 *   في الخادم حصرًا (§7.2) — قتلنا ازدواجية خوارزمية JS من الجذر.
 */

/* ── التسميات ── */

export const FREQUENCY_LABELS = {
  weekly: 'أسبوعي',
  monthly: 'شهري',
  yearly: 'سنوي',
};

/* التمييز بأيقونة + نص لا باللون وحده (D4 — وصولية) */
export const TYPE_LABELS = {
  expense: 'مصروف',
  income: 'دخل',
};

export const TYPE_ARROW = {
  expense: '↓',
  income: '↑',
};

export const RULE_STATUS = {
  active: { label: 'نشط', color: 'green' },
  paused: { label: 'موقوف يدويًا', color: 'amber' },
  suspended: { label: 'معلّق تلقائيًا', color: 'amber' },
  ended: { label: 'منتهي', color: 't4' },
};

export const OCC_STATUS = {
  pending: { label: 'بانتظار قرارك', color: 'cyan' },
  needs_review: { label: 'تحتاج مراجعتك', color: 'amber' },
  failed: { label: 'فشل التسجيل', color: 'red' },
  generated: { label: 'مسجّل', color: 'green' },
  skipped: { label: 'تم تجاوزه', color: 't4' },
};

/* ── العد التنازلي للموعد القادم ── */

/**
 * فرق الأيام الكامل بين تاريخين ISO (Y-m-d) — مرساة UTC تمنع
 * مفاجآت DST. يعود null عند غياب التاريخ.
 */
export function daysUntil(dueDate, todayStr) {
  if (!dueDate) return null;
  const due = new Date(`${dueDate}T00:00:00Z`);
  const today = new Date(`${todayStr}T00:00:00Z`);
  if (Number.isNaN(due.getTime()) || Number.isNaN(today.getTime())) {
    return null;
  }
  return Math.round((due.getTime() - today.getTime()) / 86_400_000);
}

/** تسمية عربية للعد التنازلي: اليوم / غدًا / بعد N أيام / متأخر N يومًا. */
export function dueLabel(days) {
  if (days === null || days === undefined || Number.isNaN(days)) {
    return 'بلا موعد';
  }
  if (days === 0) return 'اليوم';
  if (days === 1) return 'غدًا';
  if (days === -1) return 'متأخر يومًا واحدًا';
  if (days > 1) {
    return days <= 10 ? `بعد ${days} أيام` : `بعد ${days} يومًا`;
  }
  const late = Math.abs(days);
  return late <= 10 ? `متأخر بـ${late} أيام` : `متأخر بـ${late} يومًا`;
}

/* ── المكافئ الشهري التقريبي (للعرض فقط، يوسَم ≈) ── */

/**
 * أرقام العرض فقط — الحساب الرسمي (KPIs) يتم في الخادم بالسنتات
 * الصحيحة (§9). أسبوعي ×52/12، سنوي ÷12.
 */
export function monthlyEquivalent(amount, frequency) {
  const n = Number(amount || 0);
  if (!Number.isFinite(n) || n <= 0) return 0;
  if (frequency === 'weekly') return Math.round(n * (52 / 12) * 100) / 100;
  if (frequency === 'yearly') return Math.round((n / 12) * 100) / 100;
  return n;
}

/* ── بوابات الأزرار (للعرض فقط — الخادم يفرضها عبر Policy) ── */

export function canApproveOcc(status) {
  return status === 'pending' || status === 'needs_review';
}

export function canSkipOcc(status) {
  return status === 'pending' || status === 'needs_review' || status === 'failed';
}

/** تصنيف تبويب القائمة: نشطة | موقوفة/منتهية. */
export function isRuleInactiveTab(status) {
  return status === 'paused' || status === 'suspended' || status === 'ended';
}
