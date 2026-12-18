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
  zoomXWindow,
  zoomYDomain,
} from '@/shared/lib/analytics/zoom';

const SERIES = [
  { key: 'income', label: 'دخل', color: C.green },
  { key: 'expense', label: 'مصروف', color: C.red },
  { key: 'net', label: 'صافي', color: C.amber },
  { key: 'cumulative', label: 'تراكمي', color: C.cyan },
];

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

  const total = data.length;

  const window = useMemo(() => {
    if (!total) return null;
    if (!xWin) return null;
    const w = clampWindow(xWin.start, xWin.end, total);
    return w.start === 0 && w.end >= total ? null : w;
  }, [xWin, total]);

  /* البيانات المعروضة: النافذة إن وُجدت وإلا الكل */
  const shown = useMemo(
    () => (window ? data.slice(window.start, window.end) : data),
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

  const zoomInX = (anchorAt = 0.5) =>
    setXWin((prev) => zoomXWindow(prev ?? { start: 0, end: total }, total, 1, anchorAt));

  const zoomOutX = (anchorAt = 0.5) =>
    setXWin((prev) => {
      const next = zoomXWindow(prev ?? { start: 0, end: total }, total, -1, anchorAt);
      return next.start === 0 && next.end >= total ? null : next;
    });

  const zoomInY = () => setYDom((prev) => zoomYDomain(prev ?? visibleYDomain ?? { min: 0, max: 1 }, 1));
  const zoomOutY = () => setYDom(null);
  const resetZoom = () => {
    setXWin(null);
    setYDom(null);
  };

  /* العجلة/قرص اللمس فوق الرسم: X عادي، Shift+عجلة = Y.
     passive:false ضروري لمنع زوم صفحة المتصفح فوق المخطط.
     مستمع على الحاوية (recharts يبتلع wheel داخل ComposedChart). */
  useEffect(() => {
    const node = wrapRef.current;
    if (!node) return undefined;

    const onWheel = (e) => {
      e.preventDefault();
      const into = e.deltaY < 0 ? 1 : -1;

      if (e.shiftKey) {
        if (into > 0) zoomInY();
        else zoomOutY();
      } else if (into > 0) {
        zoomInX(0.5);
      } else {
        zoomOutX(0.5);
      }
    };

    node.addEventListener('wheel', onWheel, { passive: false });
    return () => node.removeEventListener('wheel', onWheel);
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
    <div className="flex flex-col gap-3" ref={wrapRef}>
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

          {/* ★ تكبير المحاور: أزرار للجوال أولًا + حالة النافذة.
              العجلة تعمل فوق الرسم مباشرة — Shift+عجلة للمحور Y. */}
          <div className="flex flex-col gap-1.5 items-center">
            <ZoomControls
              window={window}
              total={total}
              yDomain={yDomain}
              onZoomInX={() => zoomInX(0.5)}
              onZoomOutX={() => zoomOutX(0.5)}
              onZoomInY={zoomInY}
              onZoomOutY={zoomOutY}
              onReset={resetZoom}
              compact
            />
            <div className={`${F.ar} text-[0.6rem] text-center`} style={{ color: C.t4 }}>
              عجلة الفأرة فوق الرسم = تكبير X • Shift + عجلة = تكبير Y
            </div>
          </div>

          {/* ★ تنبيه صغير: النقر على فترة يفتح تفاصيلها */}
          {onDrill && chartData.length > 0 && (
            <div className={`${F.ar} text-[0.62rem] text-center`} style={{ color: C.t4 }}>
              انقر أي فترة في المخطط لعرض معاملاتها
            </div>
          )}

          <ChartLegend items={SERIES} hidden={hidden} onToggle={onToggleSeries} />
    </div>
  );
}