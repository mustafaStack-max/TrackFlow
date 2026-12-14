import { COLORS as C, FONT as F } from '@/shared/lib/theme';
import { KpiCard, PrivilegedAmount, TrendBadge } from '@/shared/ui';
import { useAmountPrivacy } from '@/shared/hooks';
import { fmtMAD } from '@/shared/lib/format';
import {
  IcoExpense,
  IcoIncome,
  IcoScale,
  IcoTx,
  IcoWallet,
} from '@/shared/icons';

/**
 * ★ بطاقات المؤشرات — المبالغ تُعرض عبر PrivilegedAmount:
 * مخفية (•••••) افتراضيًا ولا تظهر إلا بضغطة عين واحدة تفتحها كلها.
 * بطاقة "عدد العمليات" تبقى رقمًا عاديًا (ليست مبلغًا ماليًا حساسًا).
 */
export default function DashboardKpisSection({ kpis = {}, periodLabel }) {
  const { hidden, toggle } = useAmountPrivacy();

  return (
    <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
      <KpiCard
        icon={IcoExpense}
        color={C.red}
        tag={periodLabel}
        value={
          <PrivilegedAmount
            value={`${fmtMAD(kpis.totalExpense)} MAD`}
            hidden={hidden}
            onToggle={toggle}
            color={C.red}
            size="text-[1.55rem]"
          />
        }
        label="إجمالي المصروف"
        sub={
          hidden ? null : <TrendBadge pct={kpis.prevExpensePct} invert />
        }
        predict={
          hidden || !kpis.predictedExpense
            ? null
            : `${fmtMAD(kpis.predictedExpense)} MAD`
        }
      />

      <KpiCard
        icon={IcoIncome}
        color={C.green}
        tag={periodLabel}
        value={
          <PrivilegedAmount
            value={`${fmtMAD(kpis.totalIncome)} MAD`}
            hidden={hidden}
            onToggle={toggle}
            color={C.green}
            size="text-[1.55rem]"
          />
        }
        label="إجمالي الدخل"
        sub={hidden ? null : <TrendBadge pct={kpis.prevIncomePct} />}
      />

      <KpiCard
        icon={IcoScale}
        color={C.amber}
        tag="BALANCE"
        value={
          <PrivilegedAmount
            value={`${fmtMAD(kpis.netPeriod)} MAD`}
            hidden={hidden}
            onToggle={toggle}
            color={C.amber}
            size="text-[1.55rem]"
          />
        }
        label="صافي الفترة"
      />

      <KpiCard
        icon={IcoTx}
        color={C.cyan}
        tag="COUNT"
        value={fmtMAD(kpis.txCount)}
        label="عدد العمليات"
      />

      <KpiCard
        icon={IcoWallet}
        color={C.gold}
        tag="TOTAL"
        value={
          <PrivilegedAmount
            value={`${fmtMAD(kpis.totalWealth)} MAD`}
            hidden={hidden}
            onToggle={toggle}
            color={C.gold}
            size="text-[1.55rem]"
          />
        }
        label="الثروة الإجمالية"
        sub={
          <span className={`${F.mono} text-[0.62rem]`} style={{ color: C.t3 }}>
            {kpis.accountsCount || 0} حساب
          </span>
        }
      />
    </div>
  );
}
