import { COLORS as C, FONT as F } from '@/shared/lib/theme';
import { nowStamp } from '@/shared/lib/format';
import { PageHeader } from '@/shared/ui';

export default function DashboardHeader({ periodLabel }) {
  return (
    <PageHeader
      title="لوحة التحكم"
      subtitle={`نظرة شاملة على حركة أموالك — ${periodLabel}`}
      actions={
        <span className={`${F.mono} text-[0.68rem]`} style={{ color: C.t3 }}>
          {nowStamp()}
        </span>
      }
    />
  );
}
