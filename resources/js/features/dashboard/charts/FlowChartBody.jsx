import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Area,
  Brush,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceDot,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { COLORS as C, FONT as F } from '@/shared/lib/theme';
import { ChartLegend, TooltipBox } from '@/shared/charts';
import { fmtAxis } from '@/shared/lib/format';
import { ZoomControls } from '@/shared/components';
import {
  clampWindow,
  computeYDomain,
  isFullWindow,
  zoomXWindow,
  zoomYDomain,
} from '@/shared/lib/analytics/zoom';

const SERIES = [
  { key: 'income', label: 'دخل', color: C.green },
  { key: 'expense', label: 'مصروف', color: C.red },
  { key: 'net', label: 'صافي', color: C.amber },
  { key: 'cumulative', label: 'تراكمي', color: C.cyan },
];

/* أزرار الجوال: نوتشتان لكل ضغطة (تُحسّ بضغطة، دون قفزات العجلة) */
const ZOOM_BUTTON_NOTCHES = 2;

function FlowTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;

  const point = payload[0]?.payload;

  const rows = payload
    .filter((p) => p.value !== null && p.value !== undefined)
    .map((p) => {
      const key = String(p.dataKey);
      const isPred = key.startsWith('pred');
      const baseKey = isPred ? key.slice(4).toLowerCase() : key;
      const meta = SERIES.find((s) => s.key === baseKey);

      return {
        label: (meta?.label || baseKey) + (isPred ? ' (توقع)' : ''),
        color: p.color || p.stroke || p.fill || C.t2,
        value: p.value,
      };
    });

  return (
    <TooltipBox
      title={label}
      rows={rows}
      footer={point?.isPrediction ? 'قيمة متوقعة' : null}
    />
  );
}

export default function FlowChartBody({
  chartData = [],
  bucketed = [],
  prefs = {},
  peaks = { income: null, expense: null },
  averages = { income: 0, expense: 0 },
  budgetCeiling = 0,
  onToggleSeries,
  onDrill, /* نقرة فترة مجمعة → اللوحة الجانبية */
  effectiveGranularity, /* الدقة الفعلية للتجميع (auto تُحل في الأعلى) */
}) {
  const visible = prefs.visibleSeries || {};
  const curve = prefs.curveType || 'monotone';
  const dots = prefs.showDots ? { r: 2 } : false;
  /* دقة التجميع الفعلية — تحدد هل النقرة يوم أو أسبوع أو شهر */
  const granularity = effectiveGranularity || prefs.granularity || 'day';

  /* دمج مفاتيح التوقعات بحيث تبدأ من آخر نقطة فعلية */
  const data = useMemo(
    () =>
      chartData.map((d, i) => {
        if (i === bucketed.length - 1 || d.isPrediction) {
          return { ...d, predNet: d.net, predCumulative: d.cumulative };
        }
        return { ...d, predNet: null, predCumulative: null };
      }),
    [chartData, bucketed.length]
  );

  const hidden = SERIES.filter((s) => visible[s.key] === false).map(
    (s) => s.key
  );

  /* ★ تكبير المحاور — نافذة X + مجال Y من النقاط المرئية.
     الزوم يعمل على chartData الكاملة (بما فيها التوقعات) كي لا
     تختفي عند التقريب، وY يُحسب من الفعلي فقط كي لا يتضخم بالتخيل. */
  const [xWin, setXWin] = useState(null); // null = كل الفترات
  const [yDom, setYDom] = useState(null); // null = auto
  const wrapRef = useRef(null);
  const chartAreaRef = useRef(null); // منطقة الرسم لحساب مرساة المؤشر

  const total = data.length;

  const window = useMemo(() => {
    if (!total) return null;
    if (!xWin) return null;
    const w = clampWindow(xWin.start, xWin.end, total);
    return isFullWindow(w, total) ? null : w;
  }, [xWin, total]);

  /* البيانات المعروضة: النافذة إن وُجدت وإلا الكل (تقريب للعرض فقط —
     النافذة الداخلية تبقى float فتحفظ نقطة التثبيت بلا انزلاق تراكمي) */
  const shown = useMemo(
    () => (window ? data.slice(Math.round(window.start), Math.round(window.end)) : data),
    [data, window]
  );

  /* Y من المرئي فقط عند الزوم — وإلا auto (سلوك recharts الأصلي) */
  const visibleYDomain = useMemo(
    () => (window ? computeYDomain(shown) : null),
    [window, shown]
  );

  const yDomain = yDom ?? visibleYDomain;
  const yDomainFinal = yDomain && Number.isFinite(yDomain.min) && Number.isFinite(yDomain.max)
    ? [yDomain.min, yDomain.max]
    : undefined;

  /* يُقرأ داخل مستمع العجلة دون إعادة ربط (يبقى fresh دائمًا) */
  const zoomInX = (amount, anchorAt = 0.5) =>
    setXWin((prev) => zoomXWindow(prev, total, amount, anchorAt));

  const zoomOutX = (amount, anchorAt = 0.5) =>
    setXWin((prev) => {
      const next = zoomXWindow(prev, total, amount, anchorAt);
      return isFullWindow(next, total) ? null : next;
    });

  const zoomInY = (amount) =>
    setYDom((prev) => zoomYDomain(prev, amount, visibleYDomain ?? undefined));

  const zoomOutY = () => setYDom(null);
  const resetZoom = () => {
    setXWin(null);
    setYDom(null);
  };

  /* ★ العجلة/قُرص اللمس فوق الرسم: X عادي، Shift+عجلة = Y.
     أحداث العجلة تأتي تيارات متتالية — نجمع النوتشات ونطبق زومًا
     واحدًا لكل إطار رسم (rAF): القفزة = 6% فقط، ناعمة وقابلة للضبط.
     المرساة = موضع المؤشر الأفقي داخل منطقة الرسم (النقطة تحت
     المؤشر تبقى تحته)، passive:false لمنع زوم صفحة المتصفح. */
  useEffect(() => {
    const node = wrapRef.current;
    if (!node) return undefined;

    let pendingX = 0; // نوتشات X متراكمة لهذا الإطار
    let pendingY = 0; // نوتشات Y (Shift) متراكمة
    let anchor = 0.5;
    let rafId = null;

    const flush = () => {
      rafId = null;
      if (pendingX !== 0) {
        const amount = pendingX;
        const a = anchor;
        pendingX = 0;
        if (amount > 0) zoomInX(amount, a);
        else zoomOutX(amount, a);
      }
      if (pendingY !== 0) {
        const amount = pendingY;
        pendingY = 0;
        if (amount > 0) zoomInY(amount);
        else zoomOutY();
      }
    };

    const onWheel = (e) => {
      e.preventDefault();

      /* مرساة المؤشر داخل منطقة الرسم (غير الشاشة كلها) */
      const area = chartAreaRef.current;
      if (area) {
        const rect = area.getBoundingClientRect();
        if (rect.width > 0) {
          anchor = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
        }
      }

      const into = e.deltaY < 0 ? 1 : -1;
      if (e.shiftKey) pendingY += into;
      else pendingX += into;

      if (rafId == null) rafId = requestAnimationFrame(flush);
    };

    node.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      node.removeEventListener('wheel', onWheel);
      if (rafId != null) cancelAnimationFrame(rafId);
    };
  }, [total, visibleYDomain]);

  /* ★ نزول التفاصيل — نقرة فترة تفتح معاملاتها.
     مستوى المخطط onClick يمر عبر middleware في recharts 3.10
     ويستقبل nextState.activeIndex من إحداثيات النقرة نفسها —
     (Line نفسه لا يمرر أحداث العناصر، فالنقر على مستوى الرسم
     هو الطريق الرسمي الموثق في أنواع المكتبة).
     النقرة تعمل على النافذة المعروضة: activeIndex نسبي لـ shown. */
  const handleChartClick = (nextState) => {
    if (!onDrill) return;

    const idx = nextState?.activeIndex;
    if (idx == null) return;

    const datum = shown[Number(idx)];
    /* التوقع ليس بيانات حقيقية — لا نزول له */
    if (!datum?.date || datum.isPrediction) return;

    onDrill({
      kind: 'day',
      date: datum.date,
      /* دقة التجميع تحدد هل النقرة يوم أو أسبوع أو شهر */
      granularity,
    });
  };

  return (
    <div className="relative flex flex-col gap-3" ref={wrapRef}>
      {/* ★ أزرار التكبير العائمة: داخل زاوية الرسم، لا شريط أسفله */}
      <ZoomControls
        canZoomOut={Boolean(window)}
        isDirty={Boolean(window) || Boolean(yDom)}
        onZoomIn={() => zoomInX(ZOOM_BUTTON_NOTCHES)}
        onZoomOut={() => zoomOutX(-ZOOM_BUTTON_NOTCHES)}
        onReset={resetZoom}
      />

      {/* منطقة الرسم — مرساة العجلة تُحسب داخل هذه الحاوية */}
      <div ref={chartAreaRef} onDoubleClick={resetZoom} className="chart-area">
        <ResponsiveContainer width="100%" height={320}>
          <ComposedChart
            data={shown}
            margin={{ top: 10, right: 10, left: 0, bottom: 0 }}
            onClick={onDrill ? handleChartClick : undefined}
            style={onDrill ? { cursor: 'pointer' } : undefined}
          >
          <CartesianGrid strokeDasharray="3 3" stroke={C.b} vertical={false} />

          <XAxis
            dataKey="label"
            tick={{ fontSize: 10, fill: C.t4, fontFamily: F.mono }}
            axisLine={{ stroke: C.b }}
            tickLine={false}
            minTickGap={24}
          />

          <YAxis
            tick={{ fontSize: 10, fill: C.t4, fontFamily: F.mono }}
            axisLine={false}
            tickLine={false}
            tickFormatter={fmtAxis}
            width={56}
            domain={yDomainFinal || ['auto', 'auto']}
          />

          <Tooltip content={<FlowTooltip />} cursor={{ stroke: C.bHot }} />

          {prefs.showAverageLines && (
            <ReferenceLine
              y={averages.expense}
              stroke={C.red}
              strokeDasharray="4 4"
              strokeWidth={1}
              ifOverflow="extendDomain"
            />
          )}

          {prefs.showAverageLines && (
            <ReferenceLine
              y={averages.income}
              stroke={C.green}
              strokeDasharray="4 4"
              strokeWidth={1}
              ifOverflow="extendDomain"
            />
          )}

          {prefs.showBudgetCeiling && budgetCeiling > 0 && (
            <ReferenceLine
              y={budgetCeiling}
              stroke={C.red}
              strokeDasharray="6 3"
              strokeWidth={1.2}
              ifOverflow="extendDomain"
              label={{
                value: 'سقف الميزانية',
                position: 'insideTopRight',
                fill: C.red,
                fontSize: 9,
                fontFamily: F.ar,
              }}
            />
          )}

          <Area
            type={curve}
            dataKey="cumulative"
            stroke={C.cyan}
            fill={C.cyan}
            fillOpacity={0.12}
            strokeWidth={1.6}
            dot={false}
            hide={visible.cumulative === false}
            isAnimationActive={false}
          />

          <Line
            type={curve}
            dataKey="income"
            stroke={C.green}
            strokeWidth={2}
            dot={dots}
            hide={visible.income === false}
            isAnimationActive={false}
          />

          <Line
            type={curve}
            dataKey="expense"
            stroke={C.red}
            strokeWidth={2}
            dot={dots}
            hide={visible.expense === false}
            isAnimationActive={false}
          />

          <Line
            type={curve}
            dataKey="net"
            stroke={C.amber}
            strokeWidth={1.6}
            dot={dots}
            hide={visible.net === false}
            isAnimationActive={false}
          />

          <Line
            type="monotone"
            dataKey="predNet"
            stroke={C.amber}
            strokeWidth={1.4}
            strokeDasharray="4 4"
            dot={false}
            hide={visible.net === false}
            isAnimationActive={false}
          />

          <Line
            type="monotone"
            dataKey="predCumulative"
            stroke={C.cyan}
            strokeWidth={1.4}
            strokeDasharray="4 4"
            dot={false}
            hide={visible.cumulative === false}
            isAnimationActive={false}
          />

          {prefs.showPeaks && peaks.income !== null && bucketed[peaks.income] && (
            <ReferenceDot
              x={bucketed[peaks.income].label}
              y={bucketed[peaks.income].income}
              r={4}
              fill={C.green}
              stroke={C.card}
            />
          )}

          {prefs.showPeaks && peaks.expense !== null && bucketed[peaks.expense] && (
            <ReferenceDot
              x={bucketed[peaks.expense].label}
              y={bucketed[peaks.expense].expense}
              r={4}
              fill={C.red}
              stroke={C.card}
            />
          )}

          {prefs.showBrush && shown.length > 1 && (
            <Brush
              dataKey="label"
              height={20}
              stroke={C.bHot}
              fill={C.card2}
              travellerWidth={8}
            />
          )}
        </ComposedChart>
        </ResponsiveContainer>
      </div>

          {/* ★ تنبيه صغير: النقر على فترة يفتح تفاصيلها */}
          {onDrill && chartData.length > 0 && (
            <div className={`${F.ar} text-[0.62rem] text-center`} style={{ color: C.t4 }}>
              انقر أي فترة في المخطط لعرض معاملاتها • نقر مزدوج = إعادة ضبط التكبير
            </div>
          )}

          <ChartLegend items={SERIES} hidden={hidden} onToggle={onToggleSeries} />
    </div>
  );
}