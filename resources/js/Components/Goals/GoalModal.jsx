import { useEffect, useState } from 'react';
import useFocusTrap from '@/shared/hooks/useFocusTrap';
import { useForm } from '@inertiajs/react';
import { COLORS as C, FONT as F } from '@/shared/lib/theme';
import { fmtMAD } from '@/shared/lib/format';

const IcoClose = (p) => (<svg width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" {...p}><path d="M5 5l10 10M15 5L5 15" strokeLinecap="round" /></svg>);

const PALETTE = ['#22d3aa', '#eab308', '#38bdf8', '#f472b6', '#f97316', '#a78bfa'];

/**
 * ★ مودال إنشاء/تعديل هدف — يرسل:
 * store: POST goals.store | update: PUT goals.update (عبر uuid)
 */
export default function GoalModal({ open, onClose, goal, accounts = [] }) {
    const isEdit = !!goal;

    /* a11y: حصر التركز داخل النافذة + إعادته لفاتحها — يُستدعى
       دائمًا (قواعد Hooks) حتى وهو مغلق */
    const trap = useFocusTrap(open);
    const close = () => { trap.restoreFocus(); onClose(); };

    const { data, setData, post, put, processing, errors, reset, clearErrors } = useForm({
        name: goal?.name ?? '',
        target_amount: goal?.target_amount ?? 5000,
        saved_amount: goal?.saved_amount ?? 0,
        account_id: goal?.account?.id ?? '',
        deadline: goal?.deadline ?? '',
        color_hex: goal?.color ?? PALETTE[0],
        notes: goal?.notes ?? '',
    });

    // عند الفتح: تعبئة بيانات الهدف أو reset للإنشاء
    useEffect(() => {
        if (!open) return;
        if (goal) {
            setData({
                name: goal.name,
                target_amount: goal.target_amount,
                saved_amount: goal.saved_amount,
                account_id: goal.account?.id ?? '',
                deadline: goal.deadline ?? '',
                color_hex: goal.color,
                notes: goal.notes ?? '',
            });
        } else {
            reset();
        }
        clearErrors();
    }, [open, goal]);

    const submit = (e) => {
        e.preventDefault();
        const payload = {
            ...data,
            account_id: data.account_id || null,
            deadline: data.deadline || null,
            notes: data.notes || null,
        };
        const opts = { onSuccess: () => onClose(), preserveScroll: true };
        if (isEdit) {
            put(route('goals.update', goal.uuid), { ...opts, data: payload });
        } else {
            post(route('goals.store'), { ...opts, data: payload });
        }
    };

    const pct = data.target_amount > 0 ? Math.min((data.saved_amount / data.target_amount) * 100, 100) : 0;

    if (!open) return null;

    return (
        <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
            onClick={(e) => e.target === e.currentTarget && close()}>
            <div ref={trap.ref} role="dialog" aria-modal="true"
                aria-label={isEdit ? 'نافذة تعديل الهدف المالي' : 'نافذة إنشاء هدف مالي جديد'}
                className="w-full max-w-[520px] border shadow-2xl max-h-[90vh] overflow-y-auto"
                style={{ background: C.card, borderColor: C.bHot }}>

                {/* Header */}
                <div className="flex items-center justify-between border-b px-5 py-3" style={{ borderColor: C.b, background: C.card2 }}>
                    <div className={`${F.head} text-[0.85rem] font-bold tracking-[3px] uppercase`} style={{ color: C.green }}>
                        {isEdit ? 'تعديل الهدف' : 'هدف جديد'}
                    </div>
                    <button type="button" onClick={close} aria-label="إغلاق نافذة الهدف"
                        className="flex h-7 w-7 items-center justify-center border transition-colors"
                        style={{ borderColor: C.b, color: C.t3 }}
                        onMouseEnter={(e) => { e.currentTarget.style.color = C.red; e.currentTarget.style.borderColor = `${C.red}66`; }}
                        onMouseLeave={(e) => { e.currentTarget.style.color = C.t3; e.currentTarget.style.borderColor = C.b; }}>
                        <IcoClose />
                    </button>
                </div>

                <form onSubmit={submit} className="flex flex-col gap-4 p-5">
                    {/* اسم الهدف */}
                    <div className="flex flex-col gap-1.5">
                        <label className={`${F.mono} text-[0.6rem] tracking-[2px] uppercase`} style={{ color: C.t4 }}>
                            // اسم الهدف
                        </label>
                        <input type="text" value={data.name} onChange={(e) => setData('name', e.target.value)}
                            placeholder="مثال: سيارة، حج، طوارئ..."
                            className={`${F.ar} border px-3 py-2.5 text-[0.82rem] outline-none`}
                            style={{ background: C.card2, borderColor: errors.name ? C.red : C.b, color: C.t1 }} />
                        {errors.name && <span className={`${F.mono} text-[0.62rem]`} style={{ color: C.red }}>{errors.name}</span>}
                    </div>

                    {/* المستهدف + المدخر */}
                    <div className="grid grid-cols-2 gap-3">
                        <div className="flex flex-col gap-1.5">
                            <label className={`${F.mono} text-[0.6rem] tracking-[2px] uppercase`} style={{ color: C.t4 }}>
                                // المبلغ المستهدف (MAD)
                            </label>
                            <input type="number" min="1" step="100" value={data.target_amount}
                                onChange={(e) => setData('target_amount', e.target.value)}
                                className={`${F.mono} border px-3 py-2.5 text-[1.05rem] outline-none`}
                                style={{ background: C.card2, borderColor: errors.target_amount ? C.red : C.b, color: C.gold }} />
                            {errors.target_amount && <span className={`${F.mono} text-[0.62rem]`} style={{ color: C.red }}>{errors.target_amount}</span>}
                        </div>
                        <div className="flex flex-col gap-1.5">
                            <label className={`${F.mono} text-[0.6rem] tracking-[2px] uppercase`} style={{ color: C.t4 }}>
                                // المدخر حتى الآن (MAD)
                            </label>
                            <input type="number" min="0" step="100" value={data.saved_amount}
                                onChange={(e) => setData('saved_amount', e.target.value)}
                                className={`${F.mono} border px-3 py-2.5 text-[1.05rem] outline-none`}
                                style={{ background: C.card2, borderColor: errors.saved_amount ? C.red : C.b, color: C.cyan }} />
                            {errors.saved_amount && <span className={`${F.mono} text-[0.62rem]`} style={{ color: C.red }}>{errors.saved_amount}</span>}
                        </div>
                    </div>

                    {/* معاينة التقدم */}
                    <div className="border p-3" style={{ borderColor: C.b, background: C.card2 }}>
                        <div className="flex items-baseline justify-between mb-2">
                            <span className={`${F.ar} text-[0.7rem]`} style={{ color: C.t3 }}>معاينة التقدم</span>
                            <span className={`${F.mono} text-[0.7rem] font-bold`} style={{ color: C.t1 }}>{Math.round(pct)}%</span>
                        </div>
                        <div className="h-2 overflow-hidden rounded-full" style={{ background: `${C.green}14` }}>
                            <div className="h-full rounded-full transition-all duration-500"
                                style={{ width: `${pct}%`, background: `linear-gradient(90deg, ${data.color_hex}, ${C.green})` }} />
                        </div>
                        <div className={`${F.mono} text-[0.58rem] mt-2`} style={{ color: C.t4 }}>
                            {fmtMAD(data.saved_amount || 0)} / {fmtMAD(data.target_amount || 0)} MAD
                        </div>
                    </div>

                    {/* الموعد النهائي */}
                    <div className="flex flex-col gap-1.5">
                        <label className={`${F.mono} text-[0.6rem] tracking-[2px] uppercase`} style={{ color: C.t4 }}>
                            // الموعد النهائي (اختياري)
                        </label>
                        <input type="date" value={data.deadline} onChange={(e) => setData('deadline', e.target.value)}
                            className={`${F.mono} border px-3 py-2.5 text-[0.85rem] outline-none`}
                            style={{ background: C.card2, borderColor: errors.deadline ? C.red : C.b, color: C.t1 }} />
                        {errors.deadline && <span className={`${F.mono} text-[0.62rem]`} style={{ color: C.red }}>{errors.deadline}</span>}
                    </div>

                    {/* الحساب المرتبط */}
                    {accounts.length > 0 && (
                        <div className="flex flex-col gap-1.5">
                            <label className={`${F.mono} text-[0.6rem] tracking-[2px] uppercase`} style={{ color: C.t4 }}>
                                // ربط بحساب (اختياري)
                            </label>
                            <select value={data.account_id} onChange={(e) => setData('account_id', e.target.value)}
                                className={`${F.ar} border px-3 py-2.5 text-[0.82rem] outline-none`}
                                style={{ background: C.card2, borderColor: C.b, color: C.t1 }}>
                                <option value="">— بلا حساب —</option>
                                {accounts.map((a) => (
                                    <option key={a.id} value={a.id}>{a.name} ({a.type})</option>
                                ))}
                            </select>
                            {errors.account_id && <span className={`${F.mono} text-[0.62rem]`} style={{ color: C.red }}>{errors.account_id}</span>}
                        </div>
                    )}

                    {/* اللون */}
                    <div className="flex flex-col gap-1.5">
                        <label className={`${F.mono} text-[0.6rem] tracking-[2px] uppercase`} style={{ color: C.t4 }}>
                            // اللون
                        </label>
                        <div className="flex items-center gap-2">
                            {PALETTE.map((c) => (
                                <button key={c} type="button" onClick={() => setData('color_hex', c)}
                                    className="h-7 w-7 rounded-full border-2 transition-transform hover:scale-110"
                                    style={{ background: c, borderColor: data.color_hex === c ? C.t1 : 'transparent' }}
                                    aria-label={c} />
                            ))}
                        </div>
                    </div>

                    {/* ملاحظات */}
                    <div className="flex flex-col gap-1.5">
                        <label className={`${F.mono} text-[0.6rem] tracking-[2px] uppercase`} style={{ color: C.t4 }}>
                            // ملاحظات (اختياري)
                        </label>
                        <textarea rows="2" value={data.notes} onChange={(e) => setData('notes', e.target.value)}
                            placeholder="لماذا هذا الهدف؟ ما الذي يحفّزك؟"
                            className={`${F.ar} border px-3 py-2.5 text-[0.78rem] outline-none resize-none`}
                            style={{ background: C.card2, borderColor: errors.notes ? C.red : C.b, color: C.t1 }} />
                        {errors.notes && <span className={`${F.mono} text-[0.62rem]`} style={{ color: C.red }}>{errors.notes}</span>}
                    </div>

                    {/* Actions */}
                    <div className="flex gap-2 pt-1">
                        <button type="button" onClick={close}
                            className={`${F.head} flex-1 border py-2.5 text-[0.75rem] font-bold tracking-[1.5px] uppercase transition-colors hover:bg-white/[0.04]`}
                            style={{ borderColor: C.b, color: C.t3 }}>
                            إلغاء
                        </button>
                        <button type="submit" disabled={processing}
                            className={`${F.head} flex-1 border py-2.5 text-[0.75rem] font-bold tracking-[1.5px] uppercase transition-all hover:brightness-110 disabled:opacity-40`}
                            style={{ borderColor: `${C.green}88`, color: C.green, background: `${C.green}0d` }}>
                            {isEdit ? 'حفظ التعديلات' : 'إنشاء الهدف'}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}
