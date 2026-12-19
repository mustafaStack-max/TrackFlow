import { useEffect, useState } from 'react';
import { useForm } from '@inertiajs/react';
import { router } from '@inertiajs/react';
import { COLORS as C, FONT as F } from '@/shared/lib/theme';
import { fmtMAD } from '@/shared/lib/format';
import useFocusTrap from '@/shared/hooks/useFocusTrap';

const IcoClose = (p) => (<svg width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" {...p}><path d="M5 5l10 10M15 5L5 15" strokeLinecap="round" /></svg>);

/**
 * ★ مودال الإيداع السريع — POST goals.contribute (عبر uuid).
 * يعرض المتبقي ويقترح إكمال المبلغ المتبقي بضغطة.
 */
export default function ContributeModal({ goal, onClose }) {
    /* a11y: حصر التركز + إعادته — يُستدعى دائمًا (قواعد Hooks) */
    const trap = useFocusTrap(!!goal);
    const close = () => { trap.restoreFocus(); onClose(); };

    const { data, setData, post, processing, errors, reset, clearErrors } = useForm({
        amount: '',
    });

    useEffect(() => {
        if (goal) {
            setData('amount', '');
            clearErrors();
        }
    }, [goal]);

    if (!goal) return null;

    const remaining = Math.max(goal.target_amount - goal.saved_amount, 0);
    const pct = Math.min(((goal.saved_amount + Number(data.amount || 0)) / goal.target_amount) * 100, 100);

    const submit = (e) => {
        e.preventDefault();
        post(route('goals.contribute', goal.uuid), {
            data: { amount: data.amount },
            onSuccess: () => onClose(),
            preserveScroll: true,
        });
    };

    return (
        <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
            onClick={(e) => e.target === e.currentTarget && close()}>
            <div ref={trap.ref} role="dialog" aria-modal="true"
                aria-label={`نافذة الإيداع في هدف ${goal.name}`}
                className="w-full max-w-[420px] border shadow-2xl max-h-[90vh] overflow-y-auto"
                style={{ background: C.card, borderColor: C.bHot }}>

                {/* Header */}
                <div className="flex items-center justify-between border-b px-5 py-3" style={{ borderColor: C.b, background: C.card2 }}>
                    <div className={`${F.head} text-[0.85rem] font-bold tracking-[3px] uppercase`} style={{ color: C.cyan }}>
                        إيداع في الهدف
                    </div>
                    <button type="button" onClick={close} aria-label="إغلاق نافذة الإيداع"
                        className="flex h-7 w-7 items-center justify-center border transition-colors"
                        style={{ borderColor: C.b, color: C.t3 }}
                        onMouseEnter={(e) => { e.currentTarget.style.color = C.red; e.currentTarget.style.borderColor = `${C.red}66`; }}
                        onMouseLeave={(e) => { e.currentTarget.style.color = C.t3; e.currentTarget.style.borderColor = C.b; }}>
                        <IcoClose />
                    </button>
                </div>

                <form onSubmit={submit} className="flex flex-col gap-4 p-5">
                    {/* ملخص الهدف */}
                    <div className="border p-3" style={{ borderColor: C.b, background: C.card2 }}>
                        <div className="flex items-center gap-2">
                            <span className="h-2.5 w-2.5 rounded-full" style={{ background: goal.color }} />
                            <span className={`${F.ar} text-[0.85rem] font-bold`} style={{ color: C.t1 }}>{goal.name}</span>
                        </div>
                        <div className={`${F.mono} text-[0.62rem] mt-1.5`} style={{ color: C.t3 }}>
                            المدخر: {fmtMAD(goal.saved_amount)} / {fmtMAD(goal.target_amount)} MAD · متبقٍ {fmtMAD(remaining)}
                        </div>
                    </div>

                    {/* المبلغ */}
                    <div className="flex flex-col gap-1.5">
                        <label className={`${F.mono} text-[0.6rem] tracking-[2px] uppercase`} style={{ color: C.t4 }}>
                            // مبلغ الإيداع (MAD)
                        </label>
                        <input type="number" min="0.01" step="50" autoFocus value={data.amount}
                            onChange={(e) => setData('amount', e.target.value)}
                            className={`${F.mono} border px-3 py-2.5 text-[1.05rem] outline-none`}
                            style={{ background: C.card2, borderColor: errors.amount ? C.red : C.b, color: C.cyan }} />
                        {errors.amount && <span className={`${F.mono} text-[0.62rem]`} style={{ color: C.red }}>{errors.amount}</span>}
                    </div>

                    {/* إكمال المتبقي بضغطة */}
                    <button type="button" onClick={() => setData('amount', remaining)}
                        className={`${F.mono} self-start border px-2.5 py-1 text-[0.62rem] tracking-[1px] transition-colors hover:brightness-125`}
                            style={{ borderColor: `${C.gold}66`, color: C.gold, background: `${C.gold}0d` }}>
                        إكمال المتبقي: {fmtMAD(remaining)} MAD
                    </button>

                    {/* معاينة بعد الإيداع */}
                    {Number(data.amount) > 0 && (
                        <div className="border p-3" style={{ borderColor: C.b, background: C.card2 }}>
                            <div className="flex items-baseline justify-between mb-2">
                                <span className={`${F.ar} text-[0.7rem]`} style={{ color: C.t3 }}>بعد هذا الإيداع</span>
                                <span className={`${F.mono} text-[0.7rem] font-bold`} style={{ color: C.t1 }}>{Math.round(pct)}%</span>
                            </div>
                            <div className="h-2 overflow-hidden rounded-full" style={{ background: `${C.cyan}14` }}>
                                <div className="h-full rounded-full transition-all duration-500"
                                    style={{ width: `${pct}%`, background: `linear-gradient(90deg, ${C.cyan}, ${C.green})` }} />
                            </div>
                            {goal.saved_amount + Number(data.amount) >= goal.target_amount && (
                                <div className={`${F.ar} text-[0.65rem] mt-2`} style={{ color: C.green }}>
                                    ✓ سيكتمل الهدف بهذا الإيداع!
                                </div>
                            )}
                        </div>
                    )}

                    {/* Actions */}
                    <div className="flex gap-2 pt-1">
                        <button type="button" onClick={close}
                            className={`${F.head} flex-1 border py-2.5 text-[0.75rem] font-bold tracking-[1.5px] uppercase transition-colors hover:bg-white/[0.04]`}
                            style={{ borderColor: C.b, color: C.t3 }}>
                            إلغاء
                        </button>
                        <button type="submit" disabled={processing || !data.amount}
                            className={`${F.head} flex-1 border py-2.5 text-[0.75rem] font-bold tracking-[1.5px] uppercase transition-all hover:brightness-110 disabled:opacity-40`}
                            style={{ borderColor: `${C.cyan}88`, color: C.cyan, background: `${C.cyan}0d` }}>
                            إيداع
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}
