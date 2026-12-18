/**
 * ★ drilldown — مساعدات نزول التفاصيل (خطة الداشبورد v4).
 *
 * نقية بلا أي استيراد ليعمل عليها node --test مباشرة
 * (نفس نمط recurring.js §11).
 *
 * حدود المسؤولية (مقصودة):
 * - بناء استعلام نقطة النهاية من سياق النقر (يوم/فئة/حساب)
 * - تسمية رأس اللوحة الجانبية بحسب السياق
 * - أيقونة وشارة النوع
 * - NO fetching هنا: النداء عبر shared/lib/http في الـ hook فقط
 */

/* ── سياقات النقر المدعومة ── */

export const DRILL_KINDS = {
  day: 'day',       // نقطة مخطط التدفق / خلية خريطة الحرارة
  category: 'category', // شريحة الدونات / شريط الترتيب
  account: 'account',   // عمود مخطط الحسابات
};

/* ── أيقونات مضمنة (سلاسل SVG صغيرة — نفس أسلوب الأيقونات اليدوية للمنصة) ── */

const ICO = {
  day: '📅',
  category: '🏷',
  account: '🏦',
};

export function drillIcon(kind) {
  return ICO[kind] ?? '🔎';
}

/* ── بناء الاستعلام ── */

/**
 * يبني معاملات URL لنقطة dashboard.transactions من سياق النقر.
 * context: { kind, date?, categoryId?, categoryName?, categoryColor?, accountId?, accountName?, type?, granularity? }
 * range: نطاق الفترة الحالي + {from,to} إن كانت مخصصة.
 *
 * granularity: 'day' | 'week' | 'month' — من دقة تجميع مخطط التدفق.
 * نقرة يوم = date واحد؛ نقرة أسبوع/شهر = from/to نطاق المجموعة
 * (date الباكت هو أول يوم فيها، ونهايتها تُشتق هنا دقيقة نقية).
 */
export function buildDrillQuery(context, range = {}) {
  const params = {};
  let tightRange = false;

  /* فترة النقرة (يوم/أسبوع/شهر) — نوعا السياق معاً:
     نقرة فترة في مخطط التدفق، أو نقرة جزء فئة داخل عمود فترة
     في «الإنفاق حسب الفئة» (الفئة + نطاقها معاً). */
  if (context.date && (context.kind === DRILL_KINDS.day || context.kind === DRILL_KINDS.category)) {
    const span = groupSpan(context.date, context.granularity);
    if (span) {
      params.from = span.from;
      params.to = span.to;
      /* نطاق المجموعة أضيق من فترة الرسم — لا تدع range تعيد توسيعه */
      tightRange = true;
    } else {
      params.date = context.date;
    }
  }
  if (context.kind === DRILL_KINDS.category) {
    /* 'none' = فئة غير المصنف — نفس القيمة الحارسة في DrilldownRequest */
    params.category = context.categoryId ?? 'none';
    params.type = 'expense';
  }
  if (context.kind === DRILL_KINDS.account && context.accountId != null) {
    params.account = context.accountId;
  }
  if (context.type && !params.type) {
    params.type = context.type;
  }

  /* فترة الداشبورد الحالية — إلا إن كان سياق النقر أضيق منها */
  if (range.range) params.range = range.range;
  if (!tightRange) {
    if (range.from) params.from = range.from;
    if (range.to) params.to = range.to;
  }

  return params;
}

/**
 * نطاق مجموعة الباكت انطلاقًا من تاريخها الأول ودقتها.
 * يعيد null للدقة اليومية (يُرسل date واحد بدل نطاق).
 */
export function groupSpan(firstDate, granularity) {
  if (!granularity || granularity === 'day') return null;

  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(firstDate || ''));
  if (!m) return null;

  const [, , mo, d] = m;
  const day = Number(d);

  if (granularity === 'month') {
    const month = String(mo).padStart(2, '0');
    const year = m[1];
    const daysIn = new Date(Number(year), Number(month), 0).getDate();
    return { from: `${year}-${month}-01`, to: `${year}-${month}-${String(daysIn).padStart(2, '0')}` };
  }

  if (granularity === 'week') {
    const [year, month, dom] = [m[1], mo, d].map(Number);
    const to = new Date(year, month - 1, dom + 6);
    const toIso = `${to.getFullYear()}-${String(to.getMonth() + 1).padStart(2, '0')}-${String(to.getDate()).padStart(2, '0')}`;
    return { from: firstDate, to: toIso };
  }

  return null;
}

/* ── تسمية رأس اللوحة ── */

/** يحول ISO (2026-12-12) إلى «12 دجن 2026» — بنفس اختصارات الشهور المستخدمة في الخريطة الحرارية. */
const AR_MONTHS = [
  'ينا', 'فبر', 'مار', 'أبر', 'ماي', 'يون',
  'يول', 'غشت', 'شتن', 'أكت', 'نون', 'دجن',
];

export function arDateLabel(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
  if (!m) return String(iso || '');

  const [, y, mo, d] = m;
  const month = AR_MONTHS[Number(mo) - 1] ?? mo;
  return `${Number(d)} ${month} ${y}`;
}

/** عنوان رأس اللوحة بحسب السياق — يستدعى من Drawer فقط. */
export function drillTitle(context, fallback = 'تفاصيل') {
  switch (context?.kind) {
    case DRILL_KINDS.day:
      if (context.granularity === 'week') return `معاملات أسبوع ${arDateLabel(context.date)}`;
      if (context.granularity === 'month') return `معاملات شهر ${arDateLabel(context.date)}`;
      return `معاملات ${arDateLabel(context.date)}`;
    case DRILL_KINDS.category:
      /* فئة داخل فترة (نقرة عمود «حسب الفئة») — الفترة جزء من العنوان */
      if (context.date) {
        if (context.granularity === 'month') {
          return `${context.categoryName || 'غير مصنف'} — ${arDateLabel(context.date)}`;
        }
        return `${context.categoryName || 'غير مصنف'} — ${arDateLabel(context.date)}`;
      }
      return `فئة: ${context.categoryName || 'غير مصنف'}`;
    case DRILL_KINDS.account:
      return `حساب: ${context.accountName || '—'}`;
    default:
      return fallback;
  }
}

/** شارة فرعية تحت العنوان — نوع الحركة والفترة. */
export function drillSubtitle(context, meta = {}) {
  if (context?.kind === DRILL_KINDS.day) {
    if (context.granularity === 'week') return 'كل حركات هذا الأسبوع';
    if (context.granularity === 'month') return 'كل حركات هذا الشهر';
    return 'كل حركات هذا اليوم — دخلًا ومصروفًا';
  }
  /* فئة داخل فترة: نوع الحركة مصروف، والفترة في العنوان */
  if (context?.kind === DRILL_KINDS.category && context?.date) {
    return 'مصروف هذه الفئة ضمن الفترة المحددة';
  }
  if (meta?.period_label) return meta.period_label;
  return '';
}

/* ── عرض المجاميع ── */

/**
 * أي صفوف مجموع تُعرض في شريط الملخص: يعيد [] حين لا شيء يستحق الظهور.
 * تقبل null (حالة التحميل) وتعيد [] — الجدار عند حدود البيانات لا عند العرض.
 */
export function drillSummaryRows(meta) {
  const m = meta ?? {};
  const rows = [];
  if (m.count != null) {
    rows.push({ label: 'عملية', value: String(m.count), color: null });
  }
  if (m.income > 0) {
    rows.push({ label: 'دخل', value: `+${Number(m.income).toFixed(2)}`, sign: 'income' });
  }
  if (m.expense > 0) {
    rows.push({ label: 'مصروف', value: `-${Number(m.expense).toFixed(2)}`, sign: 'expense' });
  }
  return rows;
}

/* ── رابط «عرض الكل» ── */

/**
 * يبني رابط صفحة المعاملات بفلاتر أولية من نفس سياق اللوحة —
 * يستكمل النزول من المخطط إلى القائمة الكاملة بدون إعادة تركيب يدوي.
 */
export function buildTransactionsHref(context, range = {}) {
  const p = new URLSearchParams();

  const span = context.date ? groupSpan(context.date, context.granularity) : null;

  if (span) {
    p.set('from', span.from);
    p.set('to', span.to);
  } else if (context.kind === DRILL_KINDS.day && context.date) {
    p.set('from', context.date);
    p.set('to', context.date);
  } else if (range.from && range.to) {
    p.set('from', range.from);
    p.set('to', range.to);
  }
  if (context.kind === DRILL_KINDS.category) {
    p.set('category', String(context.categoryId ?? 'none'));
  }
  if (context.kind === DRILL_KINDS.account && context.accountId != null) {
    p.set('account', String(context.accountId));
  }
  if (context.type) {
    p.set('type', context.type);
  }

  const qs = p.toString();
  return qs ? `/transactions?${qs}` : '/transactions';
}
