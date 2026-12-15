import { COLORS as C, FONT as F } from '@/shared/lib/theme';

const IcoWarn = (p) => (
    <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" {...p}>
        <path d="M10 2l8 14H2L10 2z" strokeLinejoin="round" />
        <path d="M10 8v3M10 14v1" strokeLinecap="round" />
    </svg>
);

/**
 * ★ مودال تأكيد حذف موحّد (خطة التوحيد §6) — يحل محل:
 *  - confirm() الخام للمتصفح (المعاملات/التحويلات)
 *  - النسخ الثلاث المكررة (Budgets/Goals/Recurring ConfirmModal)
 * نمط ConfirmModal المرجعي حرفيًا: z-1100، رأس أحمر، صندوق تحذير، زرّان.
 *
 * props: { open, onClose, onConfirm, subject (عنصر بارز), message?, warning?, confirmLabel?, busy?, subjectColor? }
 */
export default function ConfirmDeleteModal({
    open,
    onClose,
    onConfirm,
    subject,
    message = 'هل تريد الحذف نهائيًا؟',
    warning,
    confirmLabel = 'حذف نهائي',
    busy = false,
    subjectColor,
}) {
    if (!open) return null;

    return (
        <div className="fixed inset-0 z-[1100] flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm"
            onClick={(e) => e.target === e.currentTarget && onClose()}>
            <div className="w-full max-w-[400px] border shadow-2xl" style={{ background: C.card, borderColor: C.bHot }}>
                <div className="border-b px-5 py-3" style={{ borderColor: C.b, background: C.card2 }}>
                    <div className={`${F.head} text-[0.82rem] font-bold tracking-[3px] uppercase flex items-center gap-2`} style={{ color: C.red }}>
                        <IcoWarn /> تأكيد الحذف
                    </div>
                </div>
                <div className="p-5">
                    <div className={`${F.ar} text-[0.85rem] leading-6 mb-1`} style={{ color: C.t1 }}>
                        {message}
                    </div>
                    {subject != null && subject !== '' && (
                        <div className={`${F.head} text-[1.05rem] font-bold mb-3`} style={{ color: subjectColor ?? C.t1 }}>
                            {subject}
                        </div>
                    )}
                    <div className={`${F.ar} text-[0.75rem] border p-2.5 mb-4`}
                        style={{ borderColor: `${C.red}44`, color: C.t3, background: `${C.red}0d` }}>
                        {warning ?? 'هذا الإجراء لا يمكن التراجع عنه.'}
                    </div>
                    <div className="flex gap-2">
                        <button type="button" onClick={onClose} disabled={busy}
                            className={`${F.head} flex-1 border py-2 text-[0.75rem] font-bold tracking-[1.5px] uppercase transition-colors hover:bg-white/[0.04] disabled:opacity-40`}
                            style={{ borderColor: C.b, color: C.t3 }}>
                            إلغاء
                        </button>
                        <button type="button" onClick={onConfirm} disabled={busy}
                            className={`${F.head} flex-1 border py-2 text-[0.75rem] font-bold tracking-[1.5px] uppercase transition-colors hover:brightness-125 disabled:opacity-40 disabled:cursor-not-allowed`}
                            style={{ borderColor: `${C.red}88`, color: C.red, background: `${C.red}0d` }}>
                            {busy ? 'جاري الحذف...' : confirmLabel}
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
}
