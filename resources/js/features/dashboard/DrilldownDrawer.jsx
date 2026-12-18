import { useEffect } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { router } from '@inertiajs/react';
import { COLORS as C, FONT as F } from '@/shared/lib/theme';
import { EmptyState, IconButton, IcoClose } from '@/shared/ui';
import { fmtMAD } from '@/shared/lib/format';
import {
  drillIcon,
  drillTitle,
  drillSubtitle,
  drillSummaryRows,
  buildTransactionsHref,
} from '@/shared/lib/drilldown';

/**
 * ★ لوحة نزول التفاصيل (Drill-Down Drawer).
 *
 * المشكلة التي حلّتها: كل رقم في مخططات الداشبورد كان نهاية مسدودة —
 * ترى «33 درهمًا يوم 12» ولا سبيل لمعرفة المعاملات التي كوّنته.
 * هذه اللوحة تجيب على السؤال الأول الذي يسأله أي مستخدم بعد كل مخطط:
 * «ورني إيه اللي حصل بالظبط».
 *
 * القرارات:
 * - تنزلق من جهة القائمة الجانبية المقابلة (في RTL: يسار الشاشة)
 * - framer-motion (نفس مكتبة التفويقات — لا اعتماد جديد)
 * - Escape + نقر الخلفية يغلقان؛ التركيز يحبس داخل اللوحة
 * - تعيد استخدام هيكل صفوف «آخر العمليات» حرفيًا — هوية موحدة
 */

const TYPE_META = {
  income: { sign: '+', color: 'green' },
  expense: { sign: '-', color: 'red' },
};

function DrawerCard({ t }) {
  const m = TYPE_META[t.type] ?? TYPE_META.expense;

  return (
    <div
      className="flex items-center gap-3 p-3 border transition-colors hover:bg-[var(--row-hover)]"
      style={{ borderColor: C.b, background: C.card, '--row-hover': C.greenTrace }}
    >
      <div className="flex-1 min-w-0">
        <div className="flex items-baseline justify-between gap-2">
          <span className={`${F.ar} text-[0.82rem] font-medium truncate`} style={{ color: C.t1 }}>
            {t.description || '—'}
          </span>
          <span className={`${F.mono} text-[0.82rem] font-bold shrink-0`} style={{ color: C[m] }}>
            {m.sign}{fmtMAD(t.amount)}
          </span>
        </div>

        <div className="flex items-center gap-2 mt-1.5 flex-wrap">
          <span
            className={`${F.mono} px-1.5 py-0.5 border text-[0.6rem]`}
            style={{
              color: t.category_color,
              borderColor: `${t.category_color}44`,
              background: `${t.category_color}15`,
            }}
          >
            {t.category}
          </span>
          <span className={`${F.mono} text-[0.62rem]`} style={{ color: C.cyan }}>
            {t.account}
          </span>
          <span className={`${F.mono} text-[0.62rem]`} style={{ color: C.t4 }}>
            {t.date} · {t.time}
          </span>
        </div>
      </div>
    </div>
  );
}

export default function DrilldownDrawer({ state, onClose }) {
  /* || {} بعد التفكيك: القيم الافتراضية تلتقط undefined فقط، لا null —
     الحالة أثناء التحميل قد تحمل null فنمسكها هنا عند الحدود. */
  const { open, context, loading, error, meta, transactions, range } = state || {};
  const ctx = context || {};
  const metaObj = meta || {};
  const txs = transactions || [];

  /* Escape يغلق — نفس توقيع مودالات المنصة */
  useEffect(() => {
    if (!open) return undefined;

    const onKey = (e) => e.key === 'Escape' && onClose?.();
    window.addEventListener('keydown', onKey);

    /* منع تمرير الخلفية واللوحة مفتوحة — نمط مودالي مألوف */
    document.body.style.overflow = 'hidden';

    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [open, onClose]);

  const summaryRows = drillSummaryRows(metaObj);
  const subtitle = drillSubtitle(ctx, metaObj);
  const allHref = buildTransactionsHref(ctx, range);

  return (
    <AnimatePresence>
      {open && (
        <>
          {/* الخلفية المعتمة — نقرها يغلق */}
          <motion.div
            key="backdrop"
            className="fixed inset-0 bg-black/70 backdrop-blur-sm"
            style={{ zIndex: 900 }}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
          />

          {/* اللوحة نفسها */}
          <motion.aside
            key="drawer"
            role="dialog"
            aria-modal="true"
            aria-label={drillTitle(ctx)}
            className="fixed top-0 bottom-0 left-0 w-full sm:w-[420px] border flex flex-col shadow-2xl"
            style={{ zIndex: 950, background: C.card, borderColor: C.bHot }}
            initial={{ x: '-100%' }}
            animate={{ x: 0 }}
            exit={{ x: '-100%' }}
            transition={{ type: 'tween', duration: 0.24, ease: [0.32, 0.72, 0, 1] }}
          >
            {/* الرأس — سياق النقر ديناميكي */}
            <div
              className="flex items-center justify-between gap-3 border-b px-5 py-4 shrink-0"
              style={{ borderColor: C.b, background: C.card2 }}
            >
              <div className="min-w-0">
                <div className={`${F.head} text-[0.85rem] font-bold tracking-[2px] flex items-center gap-2`} style={{ color: C.green }}>
                  <span aria-hidden>{drillIcon(ctx.kind)}</span>
                  {drillTitle(ctx)}
                </div>
                {subtitle && (
                  <div className={`${F.ar} text-[0.65rem] mt-1`} style={{ color: C.t3 }}>
                    {subtitle}
                  </div>
                )}
              </div>
              <IconButton hover="red" onClick={onClose} aria-label="إغلاق">
                <IcoClose />
              </IconButton>
            </div>

            {/* شريط الملخص — عددهم ومجموعهم */}
            {summaryRows.length > 0 && (
              <div
                className="grid gap-2 px-5 py-3 border-b shrink-0"
                style={{
                  borderColor: C.b,
                  gridTemplateColumns: `repeat(${summaryRows.length}, 1fr)`,
                }}
              >
                {summaryRows.map((r) => (
                  <div key={r.label} className="text-center">
                    <div className={`${F.mono} text-[1.05rem] font-bold`} style={{ color: r.sign ? C[r.sign] : C.t1 }} dir="ltr">
                      {r.value}
                    </div>
                    <div className={`${F.ar} text-[0.62rem]`} style={{ color: C.t3 }}>
                      {r.label}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* الجسم — بطاقات المعاملات / تحميل / خطأ / فراغ */}
            <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-2.5">
              {loading && (
                <div className={`${F.mono} text-[0.7rem] tracking-[2px] py-10 text-center`} style={{ color: C.t4 }}>
                  // جاري الجلب… //
                </div>
              )}

              {!loading && error && (
                <div className="p-4 border text-center" style={{ borderColor: `${C.red}44`, background: `${C.red}0d` }}>
                  <div className={`${F.ar} text-[0.75rem]`} style={{ color: C.red }}>
                    تعذّر جلب المعاملات — تحقق من الاتصال وأعد المحاولة.
                  </div>
                </div>
              )}

              {!loading && !error && txs.length === 0 && (
                <EmptyState>// لا توجد معاملات في هذا السياق //</EmptyState>
              )}

              {!loading && !error && txs.map((t) => (
                <DrawerCard key={t.id} t={t} />
              ))}
            </div>

            {/* التذييل — الاستمرار إلى القائمة الكاملة */}
            <div className="border-t px-5 py-3 shrink-0" style={{ borderColor: C.b, background: C.card2 }}>
              <button
                type="button"
                className={`${F.head} w-full border py-2.5 text-[0.8rem] font-bold tracking-[3px] uppercase transition-colors hover:brightness-125`}
                style={{ borderColor: `${C.green}88`, color: C.green, background: `${C.green}0d` }}
                onClick={() => router.visit(allHref)}
              >
                عرض الكل في المعاملات ←
              </button>
            </div>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}
