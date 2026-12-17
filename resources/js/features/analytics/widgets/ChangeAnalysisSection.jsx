import { useState } from 'react';
import { COLORS as C, FONT as F } from '@/shared/lib/theme';
import Panel from '@/shared/ui/Panel';
import { Btn } from '@/shared/ui';
import { fmtMAD } from '@/shared/lib/format';
import { downloadCsv } from '@/shared/lib/utils';
import ChangeAnalysisTable from './ChangeAnalysisTable';
import ChangeWaterfallChart from '../charts/ChangeWaterfallChart';

const DIRECTION_LABELS = {
  up: 'ارتفاع',
  down: 'انخفاض',
  stable: 'مستقر',
};

export default function ChangeAnalysisSection({ data = null, periodLabel, previousPeriodLabel }) {
  const [showDetails, setShowDetails] = useState(false);

  const color = data ? (data.direction === 'up' ? C.red : C.green) : C.t3;

  const exportCsv = () => {
    if (!data?.categories?.length) return;

    const rows = data.categories.map((c) => [
      c.name,
      c.current ?? 0,
      c.previous ?? 0,
      c.diff ?? 0,
      c.pct ?? '',
      c.contribution ?? '',
    ]);

    downloadCsv(
      [
        ['التصنيف', 'الحالية', 'السابقة', 'الفرق', 'التغير %', 'المساهمة %'],
        ...rows,
        ['الإجمالي', data.currentTotal ?? 0, data.previousTotal ?? 0, data.totalChange ?? 0, data.totalChangePct ?? '', ''],
      ],
      `change-analysis-${Date.now()}.csv`
    );
  };

  return (
    <Panel
      title="لماذا تغيّر صرفك؟"
      badge={data ? DIRECTION_LABELS[data.direction] || 'مستقر' : 'قيد التحميل'}
      right={
        <div className="flex items-center gap-2">
          {data && (
            <span
              className={`${F.mono} text-[0.75rem] font-bold px-2 py-0.5 border rounded`}
              style={{
                borderColor: `${color}44`,
                color,
                background: `${color}10`,
              }}
            >
              {Math.abs(data.previousTotal) >= 100 &&
              data.totalChangePct !== null ? (
                <span dir="ltr">
                  {`${data.totalChange > 0 ? '+' : ''}${data.totalChangePct}%`}
                </span>
              ) : (
                <span dir="ltr">
                  {`${data.totalChange > 0 ? '+' : '-'}${fmtMAD(
                    Math.abs(data.totalChange)
                  )} MAD`}
                </span>
              )}
            </span>
          )}

          {data?.categories?.length ? (
            <Btn variant="neutral" size="sm" onClick={exportCsv}>
              تصدير CSV
            </Btn>
          ) : null}
        </div>
      }
    >
      {data?.categories?.length ? (
        <div className="flex flex-col gap-4">
          {/* ★ الإجابة البصرية أولًا — الشلال يحكي القصة في 3 ثوان */}
          <ChangeWaterfallChart data={data} />

          {/* الجدول التفصيلي عند الطلب فقط — يطوى افتراضيًا لتقليل الجدار النصي */}
          <div className="flex justify-center">
            <button
              type="button"
              onClick={() => setShowDetails((v) => !v)}
              className={`${F.ar} text-[0.72rem] font-semibold underline underline-offset-4 transition-colors`}
              style={{ color: showDetails ? C.t3 : C.gold }}
            >
              {showDetails
                ? 'إخفاء جدول التفاصيل'
                : `جدول التفاصيل (${data.categories.length} تصنيف)`}
            </button>
          </div>

          {showDetails && (
            <ChangeAnalysisTable
              data={data}
              periodLabel={periodLabel}
              previousPeriodLabel={previousPeriodLabel}
            />
          )}
        </div>
      ) : (
        <ChangeAnalysisTable data={data} />
      )}
    </Panel>
  );
}
