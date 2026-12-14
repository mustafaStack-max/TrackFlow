import { memo } from 'react';
import { COLORS as C, FONT as F } from '@/shared/lib/theme';

/**
 * ★ قيمة مالية قابلة للإخفاء — لبنة الخصوصية في TrackFlow.
 *
 * عندما hidden=true تظهر القناع "•••••" بدل الرقم، ولا تظهر القيمة
 * الحقيقية إلا بعد ضغط زر العين (onToggle من الأب).
 *
 * - dir="ltr" حتى لا تقلب الأعداد داخل سياق RTL.
 * - القناع بلون خافت + تباعد حروف واسع فيحاكي شكل الرقم من بعيد.
 * - زر العين صغير (18px) بحدود الثيم؛ لا يفعّل رابط البطاقة الأب
 *   (preventDefault/stopPropagation) — الضغط على العين لا ينقل الصفحة.
 */
function PrivilegedAmount({
    value,
    hidden = false,
    onToggle,
    color,
    mask = '•••••',
    size = 'text-[1.55rem]',
    className = '',
    iconOnly = false,
    titleShow = 'إظهار المبلغ',
    titleHide = 'إخفاء المبلغ',
}) {
    const shown = !hidden;

    return (
        <span dir="ltr" className={`inline-flex items-center gap-1.5 ${className}`}>
            {!iconOnly && (
                <span
                    className={`${F.mono} ${size} font-bold leading-none`}
                    style={{
                        color: shown ? color : C.t4,
                        fontVariantNumeric: 'tabular-nums',
                        letterSpacing: shown ? undefined : '4px',
                        transition: 'color .15s',
                    }}
                >
                    {shown ? value : mask}
                </span>
            )}

            {onToggle && (
                <button
                    type="button"
                    onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        onToggle();
                    }}
                    aria-label={shown ? titleHide : titleShow}
                    title={shown ? titleHide : titleShow}
                    className="inline-flex h-[18px] w-[18px] shrink-0 items-center justify-center border transition-colors"
                    style={{
                        borderColor: shown ? `${C.green}55` : C.b,
                        background: shown ? C.greenTrace : 'transparent',
                        color: shown ? C.green : C.t4,
                    }}
                >
                    <svg width="11" height="11" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6">
                        <path d="M2 10s3-5.5 8-5.5S18 10 18 10s-3 5.5-8 5.5S2 10 2 10z" strokeLinejoin="round" />
                        <circle cx="10" cy="10" r="2.6" />
                        {!shown && <path d="M4.5 15.5L15.5 4.5" strokeLinecap="round" />}
                    </svg>
                </button>
            )}
        </span>
    );
}

export default memo(PrivilegedAmount);
