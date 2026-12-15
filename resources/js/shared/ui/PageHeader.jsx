import { COLORS as C, FONT as F } from '@/shared/lib/theme';

/**
 * ★ رأس صفحة موحّد — نمط Budgets/Goals/Recurring الرسمي (خطة التوحيد §1).
 * عنوان عربي هادئ + جملة توضيحية + منطقة أزرار يمينًا (في RTL).
 */
export default function PageHeader({ title, subtitle, actions = null, className = '' }) {
    return (
        <div className={`flex flex-wrap items-center justify-between gap-4 ${className}`}>
            <div>
                <h1 className={`${F.ar} text-[1.35rem] font-bold`} style={{ color: C.t1 }}>{title}</h1>
                {subtitle && (
                    <p className={`${F.ar} mt-1 text-[0.82rem]`} style={{ color: C.t3 }}>{subtitle}</p>
                )}
            </div>
            {actions && <div className="flex items-center gap-3">{actions}</div>}
        </div>
    );
}
