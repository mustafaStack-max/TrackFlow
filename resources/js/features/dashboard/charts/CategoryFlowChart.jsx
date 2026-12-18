import { useMemo, useState } from 'react';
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
import { EmptyState } from '@/shared/ui';
import { ChartStatCard, TooltipBox } from '@/shared/charts';

const TOP_N = 5;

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

  if (!points.length || !totals) {
    return <EmptyState>// لا توجد بيانات إنفاق حسب الفئة //</EmptyState>;
  }

  const topCat = series[0] || null;
  const topTotal = topCat ? totals.perCategory[topCat.id] || 0 : 0;
  const topShare = totals.grandTotal > 0
    ? Math.round((topTotal / totals.grandTotal) * 100)
    : 0;

  return (
    <div className="flex flex-col gap-5">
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

      <div className="w-full" style={{ height: 340 }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={data}
            margin={{ top: 10, right: 10, left: -10, bottom: 0 }}
          >
            <CartesianGrid stroke={C.greenTrace} strokeDasharray="3 3" vertical={false} />

            <XAxis
              dataKey="label"
              tick={{ fill: C.t4, fontFamily: F.mono, fontSize: 10 }}
              axisLine={{ stroke: C.b }}
              tickLine={false}
              interval={data.length > 15 ? Math.ceil(data.length / 8) - 1 : 0}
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
