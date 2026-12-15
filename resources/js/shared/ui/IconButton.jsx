import { COLORS as C, FONT as F } from '@/shared/lib/theme';

/**
 * ★ زر أيقونة موحّد (28px مربع) — تعديل/حذف/إغلاق... (خطة التوحيد §3).
 * يستبدل مقاسات 26px/30px المتفرقة وألوان hover الصلبة (#ffc107/#ff3d5a...)
 * برمز لون واحد من الثيم عبر CSS variables — يعمل في الداكن والفاتم.
 *
 * hover: 'gold' | 'red' | 'cyan' | 'green' | 'amber'
 */
export default function IconButton({ hover = 'gold', title, className = '', children, disabled, ...props }) {
    const hc = C[hover] ?? C.gold;
    return (
        <button
            type="button"
            title={title}
            disabled={disabled}
            className={`flex h-7 w-7 items-center justify-center border transition-colors hover:text-[var(--hc)] hover:border-[var(--hcb)] disabled:opacity-40 disabled:cursor-not-allowed ${className}`}
            style={{ borderColor: C.b, color: C.t3, '--hc': hc, '--hcb': `${hc}66` }}
            {...props}
        >
            {children}
        </button>
    );
}

/* أيقونات الحركة القياسية — مقاس واحد عبر الصفحات */
export const IcoEdit = (p) => (
    <svg width="12" height="12" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.4" {...p}>
        <path d="M14 2l4 4-10 10H4v-4L14 2z" strokeLinejoin="round" />
    </svg>
);
export const IcoDel = (p) => (
    <svg width="12" height="12" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" {...p}>
        <path d="M4 6h12M8 6V4h4v2M5 6l1 11h8l1-11" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
);
export const IcoClose = (p) => (
    <svg width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" {...p}>
        <path d="M5 5l10 10M15 5L5 15" strokeLinecap="round" />
    </svg>
);
