import { COLORS as C, FONT as F } from '@/shared/lib/theme';
import IconButton, { IcoClose } from './IconButton';

/**
 * ★ هيكل المودال الموحّد (خطة التوحيد §5) — مستخرج حرفيًا من
 * BudgetModal/GoalModal/RecurringModal: نفس الغلاف، نفس الرأس، نفس زر الإغلاق.
 *
 * accent: لون عنوان الرأس (green افتراضيًا — red للتأكيدات)
 */
export default function ModalShell({
    open,
    onClose,
    title,
    accent = 'green',
    maxWidth = '520px',
    z = 1000,
    children,
}) {
    if (!open) return null;
    const accentColor = C[accent] ?? C.green;

    return (
        <div
            className="fixed inset-0 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
            style={{ zIndex: z }}
            onClick={(e) => e.target === e.currentTarget && onClose?.()}
        >
            <div className="w-full border shadow-2xl max-h-[90vh] overflow-y-auto"
                style={{ maxWidth, background: C.card, borderColor: C.bHot }}>
                <div className="flex items-center justify-between border-b px-5 py-3" style={{ borderColor: C.b, background: C.card2 }}>
                    <div className={`${F.head} text-[0.85rem] font-bold tracking-[3px] uppercase`} style={{ color: accentColor }}>
                        {title}
                    </div>
                    <IconButton hover="red" onClick={onClose} aria-label="إغلاق">
                        <IcoClose />
                    </IconButton>
                </div>
                {children}
            </div>
        </div>
    );
}

/**
 * ★ زر الإرسال الموحّد داخل المودالات — نمط BudgetModal/GoalModal/RecurringModal:
 * F.head uppercase tracking + حد أخضر 88 + خلفية خضراء 0d.
 */
export function ModalSubmit({ processing = false, busyLabel = '// جاري الحفظ...', children, ...props }) {
    return (
        <button
            type="submit"
            disabled={processing}
            className={`${F.head} border py-3 text-[0.85rem] font-bold tracking-[3px] uppercase transition-colors hover:brightness-125 disabled:opacity-40 disabled:cursor-not-allowed`}
            style={{ borderColor: `${C.green}88`, color: C.green, background: `${C.green}0d` }}
            {...props}
        >
            {processing ? busyLabel : children}
        </button>
    );
}
