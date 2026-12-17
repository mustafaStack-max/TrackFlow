import { useId, useMemo, useState } from 'react';
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { COLORS as C, FONT as F } from '@/shared/lib/theme';
import { fmtAxis, fmtMAD } from '@/shared/lib/format';
import { bucketStocks, soloSelection } from '@/shared/lib/analytics';
import { EmptyState } from '@/shared/ui';
import { ChartStatCard, TooltipBox } from '@/shared/charts';

function WealthTooltip({ active, payload, label, lines, solo, changes }) {
  if (!active || !payload?.length) return null;

  const d = payload[0]?.payload;
  if (!d) return null;

  const visible = solo === null ? lines : lines.filter((l) => l.key === solo);
  const change = changes.get(d.date);

  const rows = visible.map((l) => ({
    label: l.name,
    color: l.key === 'total' ? C.gold : l.color,
    raw: `${fmtMAD(d[l.key] ?? 0)} MAD`,
  }));

  if (change !== undefined) {
    rows.push({
      label: 'تغير الفترة',
      color: change >= 0 ? C.green : C.red,
      raw: `${change >= 0 ? '+' : '-'}${fmtMAD(Math.abs(change))} MAD`,
    });
  }

  return <TooltipBox title={label} rows={rows} />;
}

export default function WealthChart({ data = null, granularity = 'day' }) {
  const gid = useId().replace(/[^a-zA-Z0-9]/g, '');
  /* ★ عزل بنقرة واحدة — نفس نمط مبيان الفئات في الداشبورد (اتساق عقلي واحد) */
  const [solo, setSolo] = useState(null);

  const lines = useMemo(() => data?.lines ?? [], [data]);
  const keys = useMemo(() => lines.map((l) => l.key), [lines]);

  const points = useMemo(
    () => bucketStocks(data?.points ?? [], granularity, keys),
    [data, granularity, keys]
  );

  const changes = useMemo(() => {
    const map = new Map();
    points.forEach((p, i) => {
      if (i > 0) {
        map.set(p.date, Math.round((p.total - points[i - 1].total) * 100) / 100);
      }
    });
    return map;
  }, [points]);

  const stats = useMemo(() => {
    if (points.length < 1) return null;

    const last = points[points.length - 1];
    /* ★ BUG-C: «بداية العرض» كانت أول نقطة مُجمَّعة — عند التجميع الشهري/الأسبوعي
       تبتلع أول مجموعة حركات اليوم الأول (راتب أول الشهر!) فتُقاس النسبة من
       نهاية الشهر الأول → نسبة سالبة زائفة. المرجع الصحيح: بداية الفترة الحقيقية
       (ثروة ما قبل حركات أول يوم) التي ترسلها الخدمة في data.start.
       ★ ولا نستخدم `|| points[0].total` هنا: القيمة 0 مرساة صحيحة تمامًا
       (حساب جديد بدأ من الصفر) لكنها falsy في JS — كانت تُستبدل بأول نقطة
       فيُلغى نمو الشهر الأول كليًا. */
    const anchor = data?.start !== undefined && data?.start !== null
      ? Number(data.start)
      : points[0].total;
    const abs = Math.round((last.total - anchor) * 100) / 100;
    const pct = anchor !== 0 ? Math.round((abs / Math.abs(anchor)) * 1000) / 10 : null;

    let best = null;
    let worst = null;

    points.forEach((p, i) => {
      if (i === 0) return;
      const ch = p.total - points[i - 1].total;
      if (!best || ch > best.ch) best = { ch, label: p.label };
      if (!worst || ch < worst.ch) worst = { ch, label: p.label };
    });

    return { last, anchor, abs, pct, best, worst };
  }, [points, data]);

  const domain = useMemo(() => {
    if (!points.length) return [0, 'auto'];

    const vals = [];
    points.forEach((p) =>
      lines.forEach((l) => {
        const shown = solo === null || l.key === solo;
        if (shown && typeof p[l.key] === 'number') {
          vals.push(p[l.key]);
        }
      })
    );

    if (!vals.length) return [0, 'auto'];

    const min = Math.min(...vals);
    const max = Math.max(...vals);
    const pad = Math.max(100, (max - min) * 0.18);

    return [
      Math.floor((min - pad) / 100) * 100,
      Math.ceil((max + pad) / 100) * 100,
    ];
  }, [points, lines, solo]);

  if (!data || !lines.length || !points.length) {
    return <EmptyState>// لا توجد حسابات لعرض تطور الثروة //</EmptyState>;
  }

  /* ★ عزل بنقرة: نقر على حساب يعرضه وحده، نقر ثانية يعيد الكل */
  const handleLegendClick = (key) => {
    setSolo((prev) => soloSelection(prev, key, keys));
  };

  const accountLines = lines.filter((l) => l.key !== 'total');
  const curveType = granularity === 'day' ? 'stepAfter' : 'monotone';
  const single = points.length === 1;

  const legendItems = lines.map((l) => ({
    key: l.key,
    label: l.name,
    color: l.key === 'total' ? C.gold : l.color,
  }));

  return (
    <div className="flex flex-col gap-5">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <ChartStatCard
          label="الثروة الحالية"
          color={C.gold}
          borderColor={`${C.gold}44`}
          background={`${C.gold}08`}
          value={
            <>
              {fmtMAD(data.current)}{' '}
              <span className="text-[0.55rem]">MAD</span>
            </>
          }
          sub={`بداية الفترة: ${fmtMAD(stats?.anchor ?? 0)} MAD`}
        />

        <ChartStatCard
          label="النمو في العرض"
          color={(stats?.abs ?? 0) >= 0 ? C.green : C.red}
          value={
            <>
              {(stats?.abs ?? 0) >= 0 ? '+' : '-'}
              {fmtMAD(Math.abs(stats?.abs ?? 0))}
              {stats?.pct !== null && stats?.pct !== undefined && (
                <span className="text-[0.6rem] ms-1">({stats.pct}%)</span>
              )}
            </>
          }
        />

        <ChartStatCard
          label="أفضل فترة"
          color={C.green}
          value={stats?.best ? `+${fmtMAD(stats.best.ch)}` : '—'}
          sub={stats?.best?.label}
        />

        <ChartStatCard
          label="أضعف فترة"
          color={C.red}
          value={stats?.worst ? `-${fmtMAD(Math.abs(stats.worst.ch))}` : '—'}
          sub={stats?.worst?.label}
        />
      </div>

      {/* ★ وسيلة إيضاح بعزل بنقرة — متطابقة مع مبيان الفئات في الداشبورد */}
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
                : `linear-gradient(135deg, ${C.gold} 33%, ${C.cyan} 33%, ${C.cyan} 66%, ${C.green} 66%)`,
            }}
          />
          الكل
        </button>

        {legendItems.map((item) => {
          const isSolo = solo === item.key;

          return (
            <button
              key={item.key}
              type="button"
              onClick={() => handleLegendClick(item.key)}
              className={`${F.head} flex items-center gap-1.5 text-[0.72rem] font-semibold px-2.5 py-1 border transition-colors`}
              style={{
                borderColor: isSolo ? item.color : C.b,
                color: isSolo ? item.color : C.t3,
                background: isSolo ? `${item.color}11` : 'transparent',
              }}
              title={isSolo ? 'معروض وحده — انقر للكل' : 'اعرضه وحده'}
            >
              <span
                className="w-2 h-2 rounded-full"
                style={{ background: item.color }}
              />
              {item.label}
            </button>
          );
        })}
      </div>

      {solo !== null && (
        <div
          className="text-center text-[0.68rem] font-medium"
          style={{ color: C.t4 }}
        >
          معروض: حساب واحد فقط —{' '}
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

      <div className="w-full" style={{ height: 320 }}>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={points} margin={{ top: 10, right: 12, left: -6, bottom: 0 }}>
            <defs>
              <linearGradient id={`gTotal${gid}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={C.gold} stopOpacity={0.22} />
                <stop offset="100%" stopColor={C.gold} stopOpacity={0} />
              </linearGradient>
            </defs>

            <CartesianGrid stroke={C.greenTrace} strokeDasharray="3 3" vertical={false} />

            <XAxis
              dataKey="label"
              tick={{ fill: C.t4, fontFamily: F.mono, fontSize: 10 }}
              axisLine={{ stroke: C.b }}
              tickLine={false}
              minTickGap={18}
              interval={points.length > 15 ? Math.ceil(points.length / 8) - 1 : 0}
            />

            <YAxis
              tick={{ fill: C.t4, fontFamily: F.mono, fontSize: 10 }}
              axisLine={false}
              tickLine={false}
              tickFormatter={fmtAxis}
              width={48}
              domain={domain}
            />

            <Tooltip
              content={
                <WealthTooltip lines={lines} solo={solo} changes={changes} />
              }
              cursor={{ stroke: C.greenDim, strokeDasharray: '3 3' }}
            />

            {(solo === null || solo === 'total') && (
              <Area
                type={curveType}
                dataKey="total"
                stroke={C.gold}
                strokeWidth={2.6}
                fill={`url(#gTotal${gid})`}
                dot={single ? { r: 4, fill: C.gold, stroke: C.card, strokeWidth: 2 } : false}
                activeDot={{ r: 6, stroke: C.gold, strokeWidth: 2, fill: C.card }}
                isAnimationActive={false}
              />
            )}

            {accountLines.map(
              (l) =>
                (solo === null || solo === l.key) && (
                  <Line
                    key={l.key}
                    type={curveType}
                    dataKey={l.key}
                    stroke={l.color}
                    strokeWidth={1.6}
                    strokeOpacity={0.9}
                    dot={single ? { r: 3, fill: l.color, stroke: C.card, strokeWidth: 1.5 } : false}
                    activeDot={{ r: 4, stroke: l.color, strokeWidth: 1.5, fill: C.card }}
                    isAnimationActive={false}
                  />
                )
            )}
          </ComposedChart>
        </ResponsiveContainer>
      </div>

      <div
        className={`${F.mono} text-[0.58rem] pt-2 border-t text-center`}
        style={{ borderColor: C.b, color: C.t4 }}
      >
        // الثروة = الرصيد الابتدائي لكل حساب + سجل العمليات · تُعرض بدقة {granularity} //
      </div>
    </div>
  );
}