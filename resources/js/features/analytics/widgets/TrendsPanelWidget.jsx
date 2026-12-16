import { useMemo, useState } from 'react';
import { COLORS as C } from '@/shared/lib/theme';
import { Panel, ToggleGroup } from '@/shared/ui';
import { GranularityPicker } from '@/shared/components';
import { autoGranularity } from '@/shared/lib/analytics';
import TrendChart from '../charts/TrendChart';
import WealthChart from '../charts/WealthChart';
import CategoryFlowChart from '../charts/CategoryFlowChart';

const VIEW_OPTIONS = [
  { value: 'trends', label: 'التدفقات' },
  { value: 'categories', label: 'حسب الفئة' },
  { value: 'wealth', label: 'تطور الثروة' },
];

const VIEW_TITLES = {
  trends: 'التدفقات والاتجاهات',
  categories: 'الإنفاق حسب الفئة عبر الزمن',
  wealth: 'تطور الثروة',
};

export default function TrendsPanelWidget({
  flow = [],
  wealth = null,
  categoryFlow = null,
  periodLabel,
}) {
  const [view, setView] = useState('trends');
  const [granularity, setGranularity] = useState('auto');

  const pointsCount = useMemo(() => {
    if (view === 'categories') return categoryFlow?.points?.length ?? 0;

    return view === 'trends' ? flow.length : (wealth?.points?.length ?? 0);
  }, [view, flow.length, categoryFlow, wealth]);

  const effGranularity = useMemo(() => {
    if (granularity !== 'auto') return granularity;

    return autoGranularity(pointsCount);
  }, [granularity, pointsCount]);

  return (
    <Panel
      title={VIEW_TITLES[view] || 'التدفقات والاتجاهات'}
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
        <GranularityPicker
          value={granularity}
          effective={effGranularity}
          onChange={setGranularity}
        />

        {view === 'trends' ? (
          <TrendChart flow={flow} granularity={effGranularity} />
        ) : view === 'categories' ? (
          <CategoryFlowChart
            categoryFlow={categoryFlow}
            granularity={effGranularity}
          />
        ) : (
          <WealthChart data={wealth} granularity={effGranularity} />
        )}
      </div>
    </Panel>
  );
}