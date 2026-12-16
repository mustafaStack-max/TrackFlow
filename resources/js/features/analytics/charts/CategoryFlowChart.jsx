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
import { bucketCategorySeries } from '@/shared/lib/analytics';
import { EmptyState } from '@/shared/ui';
import { ChartStatCard, ChartLegend, TooltipBox } from '@/shared/charts';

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

export default function CategoryFlowChart({ categoryFlow, granularity = 'day' }) {
  const categories = categoryFlow?.categories || [];
  const points = categoryFlow?.points || [];

  // الفئات الظاهرة كلها افتراضيًا — تُخفى بالنقر على وسيلة الإيضاح
  const [hidden, setHidden] = useState([]);

  const data = useMemo(
    () => bucketCategorySeries(points, granularity),
    [points, granularity]
  );

  const visible = useMemo(
    () => categories.filter((c) => !hidden.includes(c.id)),
    [categories, hidden]
  );

  const totals = useMemo(() => {
    if (!data.length) return null;

    const perCategory = {};
    let grandTotal = 0;

    data.forEach((d) => {
      categories.forEach((c) => {
        const v = Number(d[`cat_${c.id}`] || 0);
        if (v > 0) {
          perCategory[c.id] = (perCategory[c.id] || 0) + v;
          grandTotal += v;
        }
      });
    });

    return { perCategory, grandTotal };
  }, [data, categories]);

  if (!points.length || !totals) {
    return <EmptyState>// لا توجد بيانات إنفاق حسب الفئة //</EmptyState>;
  }

  const topCat = categories[0] || null;
  const topTotal = topCat ? totals.perCategory[topCat.id] || 0 : 0;
  const topShare = totals.grandTotal > 0
    ? Math.round((topTotal / totals.grandTotal) * 100)
    : 0;

  const series = visible.map((c) => ({
    id: c.id,
    name: c.name,
    color: c.color_hex || C.gold,
  }));

  const toggle = (key) => {
    setHidden((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  };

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

            {series.map((s) => (
              <Bar
                key={s.id}
                dataKey={`cat_${s.id}`}
                name={s.name}
                stackId="cats"
                fill={s.color}
                radius={[4, 4, 0, 0]}
                maxBarSize={32}
              />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>

      <ChartLegend
        items={categories.map((c) => ({
          key: c.id,
          label: c.name,
          color: c.color_hex || C.gold,
        }))}
        hidden={hidden}
        onToggle={toggle}
      />
    </div>
  );
}
