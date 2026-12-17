import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { COLORS as C, FONT as F } from '@/shared/lib/theme';
import { fmtAxis, fmtMAD } from '@/shared/lib/format';
import { buildWaterfall } from '@/shared/lib/analytics';
import { TooltipBox } from '@/shared/charts';

/**
 * ★ مبيان شلال «لماذا تغيّر صرفك؟» — الجواب في 3 ثوان بدل 30:
 * [السابق] ──> [مساهمات أعلى 5 فئات + أخرى] ──> [الحالي]
 * شريحة حمراء = فئة رفعت الصرف، خضراء = خفّضته، والفرق المتبقي يظهر صراحة.
 */
function WaterfallTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;

  const p = payload[0]?.payload;
  if (!p) return null;

  if (p.kind === 'total') {
    return (
      <TooltipBox
        title={p.name}
        rows={[{ label: 'إجمالي المصاريف', color: p.delta > 0 ? C.red : C.green, raw: `${fmtMAD(p.end)} MAD` }]}
      />
    );
  }

  const rows = [
    { label: 'المساهمة', color: p.delta > 0 ? C.red : C.green, raw: `${p.delta > 0 ? '+' : '-'}${fmtMAD(Math.abs(p.delta))} MAD` },
    { label: 'من', color: C.t3, raw: fmtMAD(p.start) },
    { label: 'إلى', color: C.t3, raw: fmtMAD(p.end) },
  ];

  return <TooltipBox title={p.name} rows={rows} />;
}

export default function ChangeWaterfallChart({ data = null, topN = 5 }) {
  const wf = buildWaterfall(
    data?.categories,
    data?.previousTotal ?? 0,
    data?.currentTotal ?? 0,
    topN
  );

  if (!wf.points.length) return null;

  // نقاط العرض: عمود البداية + المساهمات + عمود النهاية
  const chartData = [
    {
      name: 'السابق',
      kind: 'total',
      base: 0,
      delta: wf.previousTotal,
      start: 0,
      end: wf.previousTotal,
    },
    ...wf.points.map((p) => ({
      ...p,
      kind: 'delta',
      // قاعدة العمود: الصفر دائماً — نرسم [start,end] بقيم مطلقة عبر base/height
      base: Math.min(p.start, p.end),
      height: Math.abs(p.delta),
    })),
    {
      name: 'الحالي',
      kind: 'total',
      base: 0,
      delta: wf.currentTotal - wf.previousTotal,
      start: 0,
      end: wf.currentTotal,
    },
  ];

  const totalChange = wf.currentTotal - wf.previousTotal;

  return (
    <div className="flex flex-col gap-3">
      <div className="w-full" style={{ height: 300 }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={chartData} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
            <CartesianGrid stroke={C.greenTrace} strokeDasharray="3 3" vertical={false} />

            <XAxis
              dataKey="name"
              tick={{ fill: C.t4, fontFamily: F.ar, fontSize: 10 }}
              axisLine={{ stroke: C.b }}
              tickLine={false}
              interval={0}
              height={38}
              angle={chartData.length > 5 ? -28 : 0}
              textAnchor={chartData.length > 5 ? 'end' : 'middle'}
              tickFormatter={(v) => (v.length > 12 ? `${v.slice(0, 11)}…` : v)}
            />

            <YAxis
              tick={{ fill: C.t4, fontFamily: F.mono, fontSize: 10 }}
              axisLine={false}
              tickLine={false}
              tickFormatter={fmtAxis}
              width={45}
              domain={[0, 'dataMax + 200']}
            />

            <Tooltip
              content={<WaterfallTooltip />}
              cursor={{ fill: C.greenTrace }}
            />

            <Bar dataKey="height" stackId="wf" maxBarSize={46} radius={[3, 3, 0, 0]} isAnimationActive={false}>
              {chartData.map((d, i) => (
                <Cell
                  key={i}
                  fill={
                    d.kind === 'total'
                      ? C.t4
                      : d.delta > 0
                        ? C.red
                        : C.green
                  }
                  fillOpacity={d.kind === 'total' ? 0.35 : 0.85}
                />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>

      <div className="flex flex-wrap items-center justify-center gap-4">
        <span className="flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-sm" style={{ background: C.red, opacity: 0.85 }} />
          <span className={`${F.ar} text-[0.7rem]`} style={{ color: C.t3 }}>رفع الصرف</span>
        </span>

        <span className="flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-sm" style={{ background: C.green, opacity: 0.85 }} />
          <span className={`${F.ar} text-[0.7rem]`} style={{ color: C.t3 }}>خفّض الصرف</span>
        </span>

        <span className="flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-sm border" style={{ background: `${C.t4}55` }} />
          <span className={`${F.ar} text-[0.7rem]`} style={{ color: C.t3 }}>إجمالي الفترة</span>
        </span>

        <span className={`${F.mono} text-[0.62rem]`} style={{ color: totalChange > 0 ? C.red : C.green }}>
          <span dir="ltr">{`${totalChange > 0 ? '+' : '-'}${fmtMAD(Math.abs(totalChange))} MAD`}</span>{' '}
          <span className={`${F.ar}`}>فرق الفترتين</span>
        </span>
      </div>
    </div>
  );
}
