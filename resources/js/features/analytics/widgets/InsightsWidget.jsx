import { router } from '@inertiajs/react';
import { COLORS as C, FONT as F } from '@/shared/lib/theme';
import { EmptyState, INSIGHT_TYPES } from '@/shared/ui';
import InsightCard from './InsightCard';

const TYPE_ORDER = ['danger', 'warning', 'success', 'info'];

export default function InsightsWidget({ insights = [] }) {
  if (!insights || insights.length === 0) {
    return (
      <EmptyState>
        // لا توجد توصيات ذكية — جرّب فترة أطول أو أضف معاملات //
        <div className="mt-3">
          <button
            type="button"
            onClick={() => router.get('/transactions')}
            className={`${F.ar} text-[0.72rem] font-bold px-3 py-1.5 border rounded transition-all hover:brightness-110`}
            style={{ borderColor: `${C.green}88`, color: C.green, background: `${C.green}0d` }}
          >
            أضف معاملة
          </button>
        </div>
      </EmptyState>
    );
  }

  const counts = insights.reduce((acc, i) => {
    acc[i.type] = (acc[i.type] || 0) + 1;
    return acc;
  }, {});

  return (
    <div className="flex flex-col gap-4">
      <div
        className="flex flex-wrap items-center gap-2 pb-2 border-b"
        style={{ borderColor: C.b }}
      >
        <span
          className={`${F.ar} text-[0.68rem] font-semibold`}
          style={{ color: C.t3 }}
        >
          ملخص التحليلات
        </span>

        {TYPE_ORDER.filter((t) => counts[t] > 0).map((t) => {
          const cfg = INSIGHT_TYPES[t];

          return (
            <span
              key={t}
              className={`${F.mono} text-[0.6rem] font-bold px-2 py-0.5 border rounded`}
              style={{
                borderColor: `${cfg.color}66`,
                color: cfg.color,
                background: `${cfg.color}1a`,
              }}
            >
              {counts[t]} {cfg.label}
            </span>
          );
        })}
      </div>

      <div className="flex flex-col gap-3">
        {insights.map((insight, idx) => (
          <InsightCard key={idx} insight={insight} />
        ))}
      </div>

      <div
        className={`${F.ar} text-[0.62rem] pt-2 text-center`}
        style={{ color: C.t4 }}
      >
        // التوصيات تعتمد على بيانات الفترة المختارة وتُحدَّث مع كل تغيير فترة //
      </div>
    </div>
  );
}
