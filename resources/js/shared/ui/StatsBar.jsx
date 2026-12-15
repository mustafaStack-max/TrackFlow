import { COLORS as C, FONT as F } from '@/shared/lib/theme';
import { fmtMAD } from '@/shared/lib/format';

/**
 * ★ شريط الإحصاءات الموحّد — شبكة النقاط الملونة (خطة التوحيد §4).
 * مستخرج حرفيًا من Budgets/Goals/Recurring — بنية واحدة لكل الصفحات.
 *
 * items: [{ label, value, dot, kind?: 'mad' | 'count' | 'text', badge?: bool, color?: string }]
 *  - mad   : يُنسّق بـ fmtMAD + لاحقة MAD
 *  - count : رقم خام (عدّاد)
 *  - raw   : نص جاهز كما هو (إشارات +/- مثلاً) بلا لاحقة
 *  - text  : نص حر (نسبة مئوية...)
 *  - badge : يلون القيمة بلون النقطة عند > 0 (عداد «تحتاج إجراءك»)
 *  - color : يفرض لون القيمة (مثل صافٍ أحمر عند السالب)
 */
export default function StatsBar({ items = [], cols = 4, className = '' }) {
    const grid = cols === 5 ? 'md:grid-cols-5' : cols === 3 ? 'md:grid-cols-3' : 'md:grid-cols-4';

    return (
        <div className={`grid grid-cols-2 overflow-hidden rounded-lg border ${grid} ${className}`}
            style={{ background: C.card, borderColor: C.b }}>
            {items.map((x, i) => {
                const valueColor = x.color ?? (x.badge && x.v > 0 ? x.dot : C.t1);
                return (
                    <div key={x.label} className="p-4" style={{ borderInlineStart: i ? `1px solid ${C.b}` : undefined }}>
                        <div className="flex items-center gap-1.5">
                            <span className="h-1.5 w-1.5 rounded-full shrink-0" style={{ background: x.dot }} />
                            <span className={`${F.ar} text-[0.75rem]`} style={{ color: C.t4 }}>{x.label}</span>
                        </div>
                        <div className="mt-1.5 flex items-baseline gap-1.5">
                            <span className={`${F.mono} text-[1.2rem] font-bold`} style={{ color: valueColor }}>
                                {x.kind === 'mad' ? fmtMAD(x.v ?? 0) : x.v}
                            </span>
                            {x.kind === 'mad' && (
                                <span className={`${F.mono} text-[0.6rem]`} style={{ color: C.t4 }}>MAD</span>
                            )}
                        </div>
                    </div>
                );
            })}
        </div>
    );
}
