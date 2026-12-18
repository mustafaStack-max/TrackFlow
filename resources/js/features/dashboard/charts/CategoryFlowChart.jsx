import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { COLORS as C, FONT as F } from '@/shared/lib/theme';
import { fmtAxis, fmtMAD } from '@/shared/lib/format';
import {
  bucketCategorySeries,
  groupMinorCategories,
  soloSelection,
} from '@/shared/lib/analytics';
import {
  clampWindow,
  isFullWindow,
  zoomXWindow,
} from '@/shared/lib/analytics/zoom';
import { EmptyState } from '@/shared/ui';
import { ChartStatCard, TooltipBox } from '@/shared/charts';
import { ZoomControls } from '@/shared/components';

const TOP_N = 5;

/* أزرار الجوال: نوتشتان لكل ضغطة (تُحسّ بضغطة، دون قفزات العجلة) */
const ZOOM_BUTTON_NOTCHES = 2;

function CategoryTooltip({ active, payload, label, series }) {
  if (!active || !payload?.length) return null;

  const data = payload[0]?.payload;
  if (!data) return null;

  const rows = series
    .map((s) => ({
      label: s.name,
      color: s.color,
      value: data[`cat_${s.id}`] || 0,
    }))
    .filter((r) => r.value > 0)
    .sort((a, b) => b.value - a.value);

  return (
    <TooltipBox
      title={label}
      rows={rows.length > 0 ? rows : [{ label: 'لا إنفاق', color: C.t4, value: 0 }]}
      footer={`إجمالي الفترة: ${fmtMAD(data.expense || 0)} MAD`}
    />
  );
}

export default function CategoryFlowChart({ categoryFlow, granularity = 'day', onDrill }) {
  const categories = categoryFlow?.categories || [];
  const points = categoryFlow?.points || [];

  // ★ العزل: فئة واحدة معروضة — null يعني الكل
  const [solo, setSolo] = useState(null);

  const data = useMemo(
    () => bucketCategorySeries(points, granularity),
    [points, granularity]
  );

  /* ★ تجميع الفئات الهامشية في «أخرى» — أعلى N فقط تُرسم */
  const { top, other } = useMemo(
    () => groupMinorCategories(categories, points, TOP_N),
    [categories, points]
  );

  const series = useMemo(() => {
    const all = other ? [...top, other] : top;

    return all.map((c) => ({
      id: c.id,
      name: c.name,
      color: c.color_hex || C.t4,
    }));
  }, [top, other]);

  const visible = useMemo(
    () => (solo === null ? series : series.filter((s) => s.id === solo)),
    [series, solo]
  );

  const handleLegendClick = (key) => {
    setSolo((prev) => soloSelection(prev, key, series.map((s) => s.id)));
  };

  /* ★ نزول التفاصيل — نقرة جزء فئة داخل عمود فترة تفتح معاملاتها.
     Bar المكدس يرسل (data, index) عبر useMouseClickItemDispatch؛
     dataKey يحمل فئة الجزء (cat_<id>) و entry.date فترة النقرة.
     «أخرى» (OTHER_KEY) تجميع لعدة فئات صغيرة — لا نزول دقيق لها. */
  const handleBarClick = (entry, _index, context) => {
    if (!onDrill) return;

    const dataKey = String(context?.dataKey ?? '');
    if (!dataKey.startsWith('cat_')) return;

    const catId = dataKey.slice(4);
    if (catId === 'other') return;

    const datum = entry?.payload ?? entry;
    const cat = series.find((s) => String(s.id) === catId);
    if (!datum?.date || !cat) return;

    onDrill({
      kind: 'category',
      categoryId: cat.id,
      categoryName: cat.name,
      categoryColor: cat.color,
      type: 'expense',
      /* تاريخ أول يوم في الفترة المجمعة — يشتق نطاقها من الدقة */
      date: datum.date,
      granularity,
    });
  };

  const totals = useMemo(() => {
    if (!data.length) return null;

    const perCategory = {};
    let grandTotal = 0;

    data.forEach((d) => {
      series.forEach((s) => {
        const v = Number(d[`cat_${s.id}`] || 0);
        if (v > 0) {
          perCategory[s.id] = (perCategory[s.id] || 0) + v;
          grandTotal += v;
        }
      });
    });

    return { perCategory, grandTotal };
  }, [data, series]);

  /* ★ تكبير X — نفس تجربة مخطط التدفق: عجلة ناعمة (نوتشة 6% تُدمج
     في إطار رسم واحد) + أزرار عائمة داخل الرسم + نقر مزدوج للإعادة.
     المكدّس لا يحتاج زوم Y (الارتفاع نسبي دائمًا من الصفر). */
  const [xWin, setXWin] = useState(null); // null = كل الفترات
  const wrapRef = useRef(null);
  const chartAreaRef = useRef(null);

  const window = useMemo(() => {
    if (!data.length) return null;
    if (!xWin) return null;
    const w = clampWindow(xWin.start, xWin.end, data.length);
    return isFullWindow(w, data.length) ? null : w;
  }, [xWin, data.length]);

  const shown = useMemo(
    () => (window ? data.slice(Math.round(window.start), Math.round(window.end)) : data),
    [data, window]
  );

  const total = data.length;

  const zoomInX = (amount, anchorAt = 0.5) =>
    setXWin((prev) => zoomXWindow(prev, total, amount, anchorAt));

  const zoomOutX = (amount, anchorAt = 0.5) =>
    setXWin((prev) => {
      const next = zoomXWindow(prev, total, amount, anchorAt);
      return isFullWindow(next, total) ? null : next;
    });

  useEffect(() => {
    const node = wrapRef.current;
    if (!node) return undefined;

    let pending = 0;
    let anchor = 0.5;
    let rafId = null;

    const flush = () => {
      rafId = null;
      if (pending === 0) return;
      const amount = pending;
      const a = anchor;
      pending = 0;
      if (amount > 0) zoomInX(amount, a);
      else zoomOutX(amount, a);
    };

    const onWheel = (e) => {
      e.preventDefault();

      const area = chartAreaRef.current;
      if (area) {
        const rect = area.getBoundingClientRect();
        if (rect.width > 0) {
          anchor = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
        }
      }

      pending += e.deltaY < 0 ? 1 : -1;
      if (rafId == null) rafId = requestAnimationFrame(flush);
    };

    node.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      node.removeEventListener('wheel', onWheel);
      if (rafId != null) cancelAnimationFrame(rafId);
    };
  }, [total]);

  if (!points.length || !totals) {
    return <EmptyState>// لا توجد بيانات إنفاق حسب الفئة //</EmptyState>;
  }

  const topCat = series[0] || null;
  const topTotal = topCat ? totals.perCategory[topCat.id] || 0 : 0;
  const topShare = totals.grandTotal > 0
    ? Math.round((topTotal / totals.grandTotal) * 100)
    : 0;

  return (
    <div className="relative flex flex-col gap-5" ref={wrapRef}>
      {/* ★ أزرار التكبير العائمة: داخل زاوية الرسم، لا شريط أسفله */}
      <ZoomControls
        canZoomOut={Boolean(window)}
        isDirty={Boolean(window)}
        onZoomIn={() => zoomInX(ZOOM_BUTTON_NOTCHES)}
        onZoomOut={() => zoomOutX(-ZOOM_BUTTON_NOTCHES)}
        onReset={() => setXWin(null)}
      />

      <div className="grid grid-cols-3 gap-3">
        <ChartStatCard
          label="إجمالي مصاريف الفترة"
          color={C.red}
          value={
            <>
              {fmtMAD(totals.grandTotal)}{' '}
              <span className="text-[0.55rem]">MAD</span>
            </>
          }
        />

        <ChartStatCard
          label="عدد الفئات النشطة"
          color={C.cyan}
          value={categories.length}
        />

        <ChartStatCard
          label={`الأعلى: ${topCat?.name || '—'}`}
          color={topCat?.color_hex || C.gold}
          value={
            <>
              {fmtMAD(topTotal)}{' '}
              <span className="text-[0.55rem]">MAD</span>
              {topShare > 0 && (
                <span className="ms-1 text-[0.55rem]" style={{ color: C.t4 }}>
                  ({topShare}%)
                </span>
              )}
            </>
          }
        />
      </div>

      {/* منطقة الرسم — مرساة العجلة والنقر المزدوج داخل هذه الحاوية */}
      <div ref={chartAreaRef} onDoubleClick={() => setXWin(null)} className="w-full chart-area" style={{ height: 340 }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={shown}
            margin={{ top: 10, right: 10, left: -10, bottom: 0 }}
          >
            <CartesianGrid stroke={C.greenTrace} strokeDasharray="3 3" vertical={false} />

            <XAxis
              dataKey="label"
              tick={{ fill: C.t4, fontFamily: F.mono, fontSize: 10 }}
              axisLine={{ stroke: C.b }}
              tickLine={false}
              interval={shown.length > 15 ? Math.ceil(shown.length / 8) - 1 : 0}
              minTickGap={18}
            />

            <YAxis
              tick={{ fill: C.t4, fontFamily: F.mono, fontSize: 10 }}
              axisLine={false}
              tickLine={false}
              tickFormatter={fmtAxis}
              width={45}
              domain={[0, 'auto']}
            />

            <Tooltip
              content={<CategoryTooltip series={series} />}
              cursor={{ fill: C.greenTrace }}
            />

            {visible.map((s) => (
              <Bar
                key={s.id}
                dataKey={`cat_${s.id}`}
                name={s.name}
                stackId="cats"
                fill={s.color}
                stroke={C.card}
                strokeWidth={1}
                radius={[4, 4, 0, 0]}
                maxBarSize={32}
                cursor={onDrill ? 'pointer' : undefined}
                onClick={onDrill ? handleBarClick : undefined}
              />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>

      {/* ★ وسيلة إيضاح بتجربة أسرع: نقرة واحدة تعزل الفئة، و«الكل» تعيد الجميع */}
      <div className="flex flex-wrap items-center justify-center gap-2">
        <button
          type="button"
          onClick={() => setSolo(null)}
          className={`${F.head} flex items-center gap-1.5 text-[0.72rem] font-semibold px-2.5 py-1 border transition-colors`}
          style={{
            borderColor: solo === null ? C.gold : C.b,
            color: solo === null ? C.gold : C.t3,
            background: solo === null ? `${C.gold}11` : 'transparent',
          }}
        >
          <span
            className="w-2 h-2 rounded-full"
            style={{
              background: solo === null
                ? C.gold
                : `linear-gradient(135deg, ${C.green} 33%, ${C.red} 33%, ${C.red} 66%, ${C.cyan} 66%)`,
            }}
          />
          الكل
        </button>

        {series.map((s) => {
          const isSolo = solo === s.id;

          return (
            <button
              key={s.id}
              type="button"
              onClick={() => handleLegendClick(s.id)}
              className={`${F.head} flex items-center gap-1.5 text-[0.72rem] font-semibold px-2.5 py-1 border transition-colors`}
              style={{
                borderColor: isSolo ? s.color : C.b,
                color: isSolo ? s.color : C.t3,
                background: isSolo ? `${s.color}11` : 'transparent',
              }}
              title={isSolo ? 'معروضة وحدها — انقر للكل' : 'اعرضها وحدها'}
            >
              <span
                className="w-2 h-2 rounded-full"
                style={{ background: s.color }}
              />
              {s.name}
            </button>
          );
        })}
      </div>

      {solo !== null && (
        <div
          className="text-center text-[0.68rem] font-medium"
          style={{ color: C.t4 }}
        >
          معروضة: فئة واحدة فقط —{' '}
          <button
            type="button"
            onClick={() => setSolo(null)}
            className="underline font-semibold"
            style={{ color: C.gold }}
          >
            إظهار الكل
          </button>
        </div>
      )}
    </div>
  );
}
