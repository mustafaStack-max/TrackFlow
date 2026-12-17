import { AR_MONTHS_SHORT } from '@/shared/lib/theme';
import { dayLabel, monthLabel } from '@/shared/lib/format';

export const GRANULARITY_DEFS = {
  auto: { label: 'تلقائي' },
  day: { label: 'يومي' },
  week: { label: 'أسبوعي' },
  '15d': { label: 'نصف شهري' },
  month: { label: 'شهري' },
  quarter: { label: 'ربع سنوي' },
  year: { label: 'سنوي' },
};

export function autoGranularity(count) {
  if (count <= 45) return 'day';
  if (count <= 140) return 'week';
  if (count <= 420) return 'month';
  return 'year';
}
function weekKey(dateStr) {
  const d = new Date(dateStr);
  const start = new Date(d);
  start.setDate(d.getDate() - d.getDay());
  return start.toISOString().slice(0, 10);
}

const monthKey = (s) => s.slice(0, 7);
const yearKey = (s) => s.slice(0, 4);

function halfMonthKey(dateStr) {
  const d = new Date(dateStr);
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate() <= 15 ? 'A' : 'B'}`;
}

function quarterKey(dateStr) {
  const d = new Date(dateStr);
  return `${d.getFullYear()}-Q${Math.floor(d.getMonth() / 3) + 1}`;
}

function halfMonthLabel(dateStr) {
  const d = new Date(dateStr);
  const half = d.getDate() <= 15 ? '1-15' : '16-31';
  return `${half} ${AR_MONTHS_SHORT[d.getMonth()]}`;
}

function quarterLabel(dateStr) {
  const d = new Date(dateStr);
  return `ر${Math.floor(d.getMonth() / 3) + 1} ${d.getFullYear()}`;
}

const KEY_FNS = {
  week: weekKey,
  '15d': halfMonthKey,
  month: monthKey,
  quarter: quarterKey,
  year: yearKey,
};

export const LABEL_FNS = {
  week: dayLabel,
  '15d': halfMonthLabel,
  month: monthLabel,
  quarter: quarterLabel,
  year: (s) => s.slice(0, 4),
};

const round2 = (n) => Math.round(n * 100) / 100;

export function bucketSeries(series, granularity) {
  if (granularity === 'day' || !series.length) {
    return series.map((r) => ({ ...r, label: dayLabel(r.date) }));
  }

  const keyFn = KEY_FNS[granularity] || monthKey;
  const labelFn = LABEL_FNS[granularity] || monthLabel;
  const groups = new Map();

  series.forEach((r) => {
    const k = keyFn(r.date);

    if (!groups.has(k)) {
      groups.set(k, {
        key: k,
        income: 0,
        expense: 0,
        net: 0,
        cumulative: 0,
        date: r.date,
      });
    }

    const g = groups.get(k);
    g.income += r.income;
    g.expense += r.expense;
    g.net += r.net;
    g.cumulative = r.cumulative;
    g.date = r.date;
  });

  return Array.from(groups.values()).map((g) => ({
    ...g,
    income: round2(g.income),
    expense: round2(g.expense),
    net: round2(g.net),
    label: labelFn(g.date),
  }));
}

/**
 * تجميع سلسلة إنفاق الفئات (نقاط يومية بمفاتيح cat_<id>) حسب الدقة.
 * يرجع نقاطًا بقيم مجمّعة لكل فئة + إجمالي المصاريف لكل فترة.
 */
export function bucketCategorySeries(points, granularity) {
  if (granularity === 'day' || !points.length) {
    return points.map((p) => ({ ...p, label: dayLabel(p.date) }));
  }

  const keyFn = KEY_FNS[granularity] || monthKey;
  const labelFn = LABEL_FNS[granularity] || monthLabel;
  const groups = new Map();

  points.forEach((r) => {
    const k = keyFn(r.date);

    if (!groups.has(k)) {
      groups.set(k, { key: k, date: r.date, expense: 0 });
    }

    const g = groups.get(k);

    Object.keys(r).forEach((field) => {
      if (field === 'date' || field === 'label' || field === 'key') return;

      if (field === 'cat' || field === 'expense') {
        g.expense += Number(r[field] || 0);
      } else if (field.startsWith('cat_')) {
        g[field] = round2((g[field] || 0) + Number(r[field] || 0));
      }
    });

    g.date = r.date;
  });

  return Array.from(groups.values()).map((g) => ({
    ...g,
    expense: round2(g.expense),
    label: labelFn(g.date),
  }));
}

export function bucketStocks(points, granularity, keys) {
  if (!points.length) return [];

  if (granularity === 'day') {
    return points.map((p) => ({ ...p, label: dayLabel(p.date) }));
  }

  const keyFn = KEY_FNS[granularity] || monthKey;
  const labelFn = LABEL_FNS[granularity] || monthLabel;
  const groups = new Map();

  points.forEach((p) => {
    groups.set(keyFn(p.date), p);
  });

  return Array.from(groups.values()).map((p) => {
    const out = { key: keyFn(p.date), date: p.date, label: labelFn(p.date) };

    keys.forEach((k) => {
      out[k] = p[k];
    });

    return out;
  });
}

/**
 * ★ منطق «العزل» لمبيان الفئات — تجربة استخدام أسرع:
 * النقر على فئة يعرضها وحدها مباشرة (بدل إخفاء البقية واحداً واحداً)،
 * والنقر على المعزولة يعيد الكل. يعيد المفتاح النهائي لكل فترة.
 */
export function soloSelection(prev, clicked, allKeys) {
  const keys = Array.isArray(allKeys) ? allKeys : [];

  if (clicked === undefined || clicked === null) return null;

  // النقر على الفئة المعزولة نفسها → إلغاء العزل (الكل ظاهر)
  if (prev === clicked) return null;

  // فترة معزولة جديدة — يعرضها وحدها فورًا
  if (prev !== null && keys.includes(prev)) {
    return clicked;
  }

  return clicked;
}

/**
 * ★ تجميع الفئات الهامشية في خانة «أخرى».
 * يُرجع قائمة أعلى N فئات (كما هي) + خانة مجمّعة لبقية الفئات
 * تحمل المفتاح OTHER_KEY واسم label و مجموع القيم لكل نقطة.
 */
export const OTHER_KEY = 'other';

/**
 * ★ تحويل بيانات «لماذا تغيّر صرفك؟» إلى نقاط مبيان شلال.
 * السؤال بصري — الإجابة يجب أن تكون بصرية:
 *   السابق ── [مساهمات +/-] ──> الحالي
 * كل فئة تصبح شريحة: مساهمة موجبة (ارتفاع، أحمر) أو سالبة (انخفاض، أخضر).
 * يعيد نقاطًا: { name, start, end, delta, direction } + إجماليات للملخص.
 */
export function buildWaterfall(categories, previousTotal, currentTotal, topN = 5) {
  const cats = (Array.isArray(categories) ? categories : [])
    .filter((c) => c && Math.abs(Number(c.diff) || 0) > 0.005)
    .sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff));

  if (!cats.length) {
    return { points: [], top: [], previousTotal: 0, currentTotal: 0, shown: 0 };
  }

  // أعلى N مساهمات + «أخرى» لبقية الفئات الصغيرة
  const top = cats.slice(0, topN);
  const rest = cats.slice(topN);

  let cursor = previousTotal;
  const points = top.map((c) => {
    const delta = Number(c.diff) || 0;
    const p = {
      id: c.id,
      name: c.name,
      color_hex: c.color_hex,
      start: cursor,
      end: cursor + delta,
      delta,
      direction: c.direction,
    };

    cursor += delta;

    return p;
  });

  if (rest.length > 0) {
    const restDelta = rest.reduce((s, c) => s + (Number(c.diff) || 0), 0);

    points.push({
      id: OTHER_KEY,
      name: `أخرى (${rest.length})`,
      color_hex: null,
      start: cursor,
      end: cursor + restDelta,
      delta: restDelta,
      direction: restDelta > 0 ? 'up' : 'down',
    });

    cursor += restDelta;
  }

  return {
    points,
    top,
    previousTotal: round2(previousTotal),
    currentTotal: round2(currentTotal),
    shown: cats.length,
  };
}

export function groupMinorCategories(categories, points, topN = 5) {
  const safeCats = Array.isArray(categories) ? categories : [];
  const safePoints = Array.isArray(points) ? points : [];

  if (safeCats.length <= topN) {
    return { top: safeCats, other: null, grouped: safeCats.map((c) => c.id) };
  }

  // الفئات مرتبة تنازليًا حسب total من الخلفية — أعلى N تبقى كما هي
  const top = safeCats.slice(0, topN);
  const minor = safeCats.slice(topN);

  const topIds = new Set(top.map((c) => c.id));
  const minorIds = minor.map((c) => c.id);

  const groupedPoints = safePoints.map((p) => {
    const out = { ...p };

    // احذف مفاتيح الفئات الصغيرة الفردية
    minorIds.forEach((id) => {
      delete out[`cat_${id}`];
    });

    // اجمعها في cat_<OTHER_KEY>
    let otherSum = 0;
    minorIds.forEach((id) => {
      otherSum += Number(p[`cat_${id}`] || 0);
    });

    if (minor.length > 0) {
      out[`cat_${OTHER_KEY}`] = round2(otherSum);
    }

    return out;
  });

  const otherTotal = round2(minor.reduce((s, c) => s + Number(c.total || 0), 0));

  const other = {
    id: OTHER_KEY,
    name: `أخرى (${minor.length})`,
    color_hex: null,
    total: otherTotal,
    count: minor.length,
  };

  return { top, other, grouped: groupedPoints };
}