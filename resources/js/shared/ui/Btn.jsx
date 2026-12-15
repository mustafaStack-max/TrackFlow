import { COLORS as C, FONT as F } from '@/shared/lib/theme';

/**
 * ★ الزر الموحّد — كل أزرار التطبيق تمر من هنا (خطة التوحيد §2).
 * الأنماط مستخرجة حرفيًا من الصفحات المرجعية (Budgets/Goals/Recurring):
 *
 * primary   — أخضر مصمت: زر إنشاء الرئيسي في رأس الصفحة والفراغات
 * soft      — أخضر شفيف (حد 88 + خلفية 0d): تأكيدات المودالات وأزرار «ثبّته/سجّل»
 * danger    — أحمر شفيف: حذف نهائي
 * neutral   — محايد (حد الثيم): إلغاء/فلاتر/ثانوي
 *
 * لا يُقبل أي لون hex خارج هذه الرموز — يعمل في الوضعين الداكن والفاتح.
 */
const VARIANTS = {
    primary: { border: 'transparent', bg: C.green, color: C.void, hover: 'brightness' },
    soft:    { border: `${C.green}88`, bg: `${C.green}0d`, color: C.green, hover: 'brightness' },
    danger:  { border: `${C.red}88`, bg: `${C.red}0d`, color: C.red, hover: 'brightness' },
    neutral: { border: C.b, bg: C.card2, color: C.t3, hover: 'neutral' },
};

export default function Btn({
    variant = 'primary',
    size = 'md',
    icon = null,
    full = false,
    className = '',
    children,
    disabled,
    type = 'button',
    ...props
}) {
    const v = VARIANTS[variant] ?? VARIANTS.primary;
    const sizeCls = size === 'sm'
        ? 'px-3 py-1.5 text-[0.72rem]'
        : 'px-4 py-2.5 text-[0.82rem]';

    return (
        <button
            type={type}
            disabled={disabled}
            className={`flex items-center ${full ? 'w-full justify-center' : ''} gap-2 rounded-md border ${sizeCls} font-bold transition-all ${
                v.hover === 'brightness' ? 'hover:brightness-110' : 'hover:bg-white/[0.05]'
            } active:translate-y-px disabled:opacity-40 disabled:cursor-not-allowed disabled:active:translate-y-0 ${className}`}
            style={{ background: v.bg, borderColor: v.border, color: v.color }}
            {...props}
        >
            {icon}
            {children}
        </button>
    );
}

/* أيقونة الزائد المستعملة في كل أزرار «جديد» — مقاس واحد لا مقاسات */
export const IcoPlus = (p) => (
    <svg width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" {...p}>
        <path d="M10 4v12M4 10h12" strokeLinecap="round" />
    </svg>
);
