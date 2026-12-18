import { useCallback, useMemo, useState } from 'react';
import { COLORS as C } from '@/shared/lib/theme';
import { Panel, ToggleGroup } from '@/shared/ui';
import { useChartPrefs } from '@/shared/hooks';
import { downloadCsv } from '@/shared/lib/utils';

import FlowToolbar from './FlowToolbar';
import FlowStatsRow from './FlowStatsRow';
import FlowChartBody from './FlowChartBody';
import useFlowChartData from './useFlowChartData';
import CategoryFlowChart from './CategoryFlowChart';
import {
  bucketCategorySeries,
  groupMinorCategories,
  autoGranularity,
} from '@/shared/lib/analytics';

const VIEW_OPTIONS = [
  { value: 'flow', label: 'التدفق المالي' },
  { value: 'categories', label: 'حسب الفئة' },
];

const TOP_N = 5;

function exportCategoryFlow(categoryFlow, granularity) {
  const categories = categoryFlow?.categories || [];
  const points = categoryFlow?.points || [];

  /* ★ نفس منطق المبيان: أعلى N + «أخرى» — التصدير يطابق ما يراه المستخدم */
  const { top, other, grouped } = groupMinorCategories(
    categories,
    points,
    TOP_N
  );
  const bucketed = bucketCategorySeries(grouped, granularity);

  const exportSeries = other ? [...top, other] : top;

  const header = ['الفترة', ...exportSeries.map((c) => c.name), 'الإجمالي'];

  const rows = bucketed.map((b) => [
    b.label,
    ...exportSeries.map((c) => b[`cat_${c.id}`] || 0),
    b.expense || 0,
  ]);

  downloadCsv([header, ...rows], `category-flow-${granularity}.csv`);
}

/* ★ عرض «حسب الفئة» — نفس شريط أدوات التدفق: فترة + دقة + تصدير */
function CategoryFlowView({
  categoryFlow,
  range,
  customFrom,
  customTo,
  onRangeChange,
  granularity,
  onGranularityChange,
  periodLabel,
  onExport,
  onDrill,
}) {
  const points = categoryFlow?.points || [];

  const effGranularity = useMemo(
    () =>
      granularity === 'auto' ? autoGranularity(points.length) : granularity,
    [granularity, points.length]
  );

  return (
    <>
      <FlowToolbar
        range={range}
        customFrom={customFrom}
        customTo={customTo}
        onRangeChange={onRangeChange}
        granularity={granularity}
        effectiveGranularity={effGranularity}
        onGranularityChange={onGranularityChange}
        onExport={onExport}
        canExport={points.length > 0}
      />

      <CategoryFlowChart
        categoryFlow={categoryFlow}
        granularity={effGranularity}
        onDrill={onDrill}
      />
    </>
  );
}

export default function FlowChartSection({
  series = [],
  categoryFlow = null,
  range = 'month',
  customFrom = null,
  customTo = null,
  onRangeChange,
  periodLabel,
  onDrill,
}) {
  const [prefs, setPrefs] = useChartPrefs();
  const [view, setView] = useState('flow');

  const custom = useMemo(
    () => (customFrom && customTo ? { from: customFrom, to: customTo } : null),
    [customFrom, customTo]
  );

  const {
    bucketed,
    chartData,
    effectiveGranularity,
    peaks,
    averages,
    budgetCeiling,
    stats,
  } = useFlowChartData({
    series,
    range,
    custom,
    granularity: prefs.granularity,
    prefs,
  });

  const handleGranularityChange = useCallback(
    (g) => setPrefs((p) => ({ ...p, granularity: g })),
    [setPrefs]
  );

  const handleToggleSeries = useCallback(
    (key) =>
      setPrefs((p) => ({
        ...p,
        visibleSeries: { ...p.visibleSeries, [key]: !p.visibleSeries[key] },
      })),
    [setPrefs]
  );

  const handleExport = useCallback(() => {
    if (view === 'categories') {
      exportCategoryFlow(categoryFlow, prefs.granularity);
      return;
    }

    const rows = [
      ['الفترة', 'دخل', 'مصروف', 'صافي', 'تراكمي'],
      ...bucketed.map((b) => [
        b.label,
        b.income,
        b.expense,
        b.net,
        b.cumulative,
      ]),
    ];

    downloadCsv(rows, `flow-${range}.csv`);
  }, [view, categoryFlow, prefs.granularity, bucketed, range]);

  return (
    <Panel
      title={view === 'flow' ? 'تحليل التدفق المالي' : 'الإنفاق حسب الفئة عبر الزمن'}
      badge={periodLabel}
      right={
        <ToggleGroup
          options={VIEW_OPTIONS}
          value={view}
          onChange={setView}
          activeColor={C.gold}
        />
      }
    >
      <div className="flex flex-col gap-4">
        {view === 'flow' ? (
          <>
            <FlowToolbar
              range={range}
              customFrom={customFrom}
              customTo={customTo}
              onRangeChange={onRangeChange}
              granularity={prefs.granularity}
              effectiveGranularity={effectiveGranularity}
              onGranularityChange={handleGranularityChange}
              prefs={prefs}
              setPrefs={setPrefs}
              onExport={handleExport}
              canExport={bucketed.length > 0}
            />

            <FlowStatsRow stats={stats} />

            <FlowChartBody
              chartData={chartData}
              bucketed={bucketed}
              prefs={prefs}
              peaks={peaks}
              averages={averages}
              budgetCeiling={budgetCeiling}
              onToggleSeries={handleToggleSeries}
              onDrill={onDrill}
              effectiveGranularity={effectiveGranularity}
            />
          </>
        ) : (
          <CategoryFlowView
            categoryFlow={categoryFlow}
            range={range}
            customFrom={customFrom}
            customTo={customTo}
            onRangeChange={onRangeChange}
            granularity={prefs.granularity}
            onGranularityChange={handleGranularityChange}
            periodLabel={periodLabel}
            onExport={handleExport}
            onDrill={onDrill}
          />
        )}
      </div>
    </Panel>
  );
}
