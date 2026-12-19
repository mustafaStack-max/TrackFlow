import { useEffect, useState } from 'react';
import { useForm } from '@inertiajs/react';
import { COLORS as C, FONT as F } from '@/shared/lib/theme';
import { fmtMAD, todayIso } from '@/shared/lib/format';
import { post } from '@/shared/lib/http';
import { FREQUENCY_LABELS, monthlyEquivalent } from '@/shared/lib/recurring';
import CategoryPicker from '@/shared/ui/CategoryPicker';
import useFocusTrap from '@/shared/hooks/useFocusTrap';

const IcoClose = (p) => (<svg width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" {...p}><path d="M5 5l10 10M15 5L5 15" strokeLinecap="round" /></svg>);

/**
 * ★ مودال إنشاء/تعديل التزام متكرر — نمط BudgetModal حرفيًا (خطة v3 §11.2).
 * - معاينة «أقرب 3 مواعيد» من recurring.preview في الخادم حصرًا — لا
 *   حساب JS مستقل (§7.2).
 * - مفتاح «سجّلها تلقائيًا / اسألني» + نهاية اختيارية + ملاحظات.
 * - prefill: من مقترح التثبيت — يفتح معبأً والمستخدم يؤكد كل الحقول.
 * - store: POST recurring.store | update: PUT recurring.update (عبر uuid).
 */
export default function RecurringModal({ open, onClose, rule, accounts = [], categories = [], prefill = null }) {
    const isEdit = !!rule;

    /* a11y: حصر التركز + إعادته — يُستدعى دائمًا (قواعد Hooks) */
    const trap = useFocusTrap(open);
    const close = () => { trap.restoreFocus(); onClose(); };
    const [previewDates, setPreviewDates] = useState([]);
    const [previewing, setPreviewing] = useState(false);

    const { data, setData, post: formPost, put, processing, errors, reset, clearErrors } = useForm({
        name: '',
        type: 'expense',
        amount: 1000,
        account_id: '',
        category_id: '',
        frequency: 'monthly',
        start_date: todayIso(),
        end_date: '',
        auto_generate: true,
        notes: '',
    });

    // عند الفتح: تعبئة تعديل، أو مقترح، أو reset للإنشاء
    useEffect(() => {
        if (!open) return;
        if (rule) {
            setData({
                name: rule.name ?? '',
                type: rule.type ?? 'expense',
                amount: rule.amount ?? 1000,
                account_id: rule.account?.id ?? '',
                category_id: rule.category?.id ?? '',
                frequency: rule.frequency ?? 'monthly',
                start_date: rule.start_date ?? todayIso(),
                end_date: rule.end_date ?? '',
                auto_generate: rule.auto_generate ?? true,
                notes: rule.notes ?? '',
            });
        } else if (prefill) {
            reset();
            setData({
                name: prefill.name ?? '',
                type: 'expense',
                amount: prefill.amount ?? 1000,
                account_id: '',
                category_id: prefill.category_id ?? '',
                frequency: prefill.frequency ?? 'monthly',
                start_date: todayIso(),
                end_date: '',
                auto_generate: true,
                notes: '',
            });
        } else {
            reset();
            setData('start_date', todayIso());
        }
        clearErrors();
        setPreviewDates([]);
    }, [open, rule, prefill]);

    // معاينة المواعيد من الخادم — debounce خفيف على الجدولة فقط
    useEffect(() => {
        if (!open) return undefined;
        if (!data.frequency || !data.start_date) return undefined;

        let cancelled = false;
        const timer = setTimeout(async () => {
            setPreviewing(true);
            const res = await post(route('recurring.preview'), {
                frequency: data.frequency,
                start_date: data.start_date || null,
                end_date: data.end_date || null,
            });
            if (!cancelled) {
                setPreviewDates(res.ok && res.data?.dates ? res.data.dates : []);
                setPreviewing(false);
            }
        }, 350);

        return () => { cancelled = true; clearTimeout(timer); setPreviewing(false); };
    }, [open, data.frequency, data.start_date, data.end_date]);

    const submit = (e) => {
        e.preventDefault();
        const payload = {
            name: data.name,
            type: data.type,
            amount: data.amount,
            account_id: data.account_id || null,
            category_id: data.category_id || null,
            frequency: data.frequency,
            start_date: data.start_date,
            end_date: data.end_date || null,
            auto_generate: data.auto_generate,
            notes: data.notes || null,
        };
        const opts = { onSuccess: () => onClose(), preserveScroll: true };
        if (isEdit) {
            put(route('recurring.update', rule.uuid), { ...opts, data: payload });
        } else {
            formPost(route('recurring.store'), { ...opts, data: payload });
        }
    };

    const selectedAccount = accounts.find((a) => a.id === Number(data.account_id));
    const monthly = monthlyEquivalent(data.amount, data.frequency);

    if (!open) return null;

    return (
        <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
            onClick={(e) => e.target === e.currentTarget && close()}>
            <div ref={trap.ref} role="dialog" aria-modal="true"
                aria-label={isEdit ? 'نافذة تعديل التزام متكرر' : 'نافذة إنشاء التزام متكرر'}
                className="w-full max-w-[520px] border shadow-2xl max-h-[90vh] overflow-y-auto"
                style={{ background: C.card, borderColor: C.bHot }}>

                {/* Header */}
                <div className="flex items-center justify-between border-b px-5 py-3" style={{ borderColor: C.b, background: C.card2 }}>
                    <div className={`${F.head} text-[0.85rem] font-bold tracking-[3px] uppercase`} style={{ color: C.green }}>
                        {isEdit ? 'تعديل التزام' : 'التزام جديد'}
                    </div>
                    <button type="button" onClick={close} aria-label="إغلاق نافذة الالتزام"
                        className="flex h-7 w-7 items-center justify-center border transition-colors"
                        style={{ borderColor: C.b, color: C.t3 }}
                        onMouseEnter={e => { e.currentTarget.style.color = C.red; e.currentTarget.style.borderColor = `${C.red}66`; }}
                        onMouseLeave={e => { e.currentTarget.style.color = C.t3; e.currentTarget.style.borderColor = C.b; }}>
                        <IcoClose />
                    </button>
                </div>

                <form onSubmit={submit} className="flex flex-col gap-4 p-5">
                    {/* الاسم */}
                    <div className="flex flex-col gap-1.5">
                        <label className={`${F.mono} text-[0.6rem] tracking-[2px] uppercase`} style={{ color: C.t4 }}>
                            // اسم الالتزام
                        </label>
                        <input type="text" value={data.name} onChange={(e) => setData('name', e.target.value)}
                            placeholder="مثال: كراء المنزل الشهري"
                            className={`${F.ar} border px-3 py-2.5 text-[0.82rem] outline-none`}
                            style={{ background: C.card2, borderColor: errors.name ? C.red : C.b, color: C.t1 }} />
                        {errors.name && <span className={`${F.mono} text-[0.62rem]`} style={{ color: C.red }}>{errors.name}</span>}
                    </div>

                    {/* النوع — أيقونة + نص لا باللون وحده (D4) */}
                    <div className="flex flex-col gap-1.5">
                        <label className={`${F.mono} text-[0.6rem] tracking-[2px] uppercase`} style={{ color: C.t4 }}>
                            // النوع
                        </label>
                        <div className="grid grid-cols-2 gap-1.5">
                            {[['expense', '↓ مصروف'], ['income', '↑ دخل']].map(([v, l]) => (
                                <button key={v} type="button" onClick={() => setData('type', v)}
                                    className={`${F.ar} border py-2 text-[0.78rem] font-semibold transition-colors`}
                                    style={data.type === v
                                        ? { borderColor: v === 'expense' ? C.red : C.cyan, color: v === 'expense' ? C.red : C.cyan, background: `${v === 'expense' ? C.red : C.cyan}0d` }
                                        : { borderColor: C.b, color: C.t3, background: C.card2 }}>
                                    {l}
                                </button>
                            ))}
                        </div>
                        {errors.type && <span className={`${F.mono} text-[0.62rem]`} style={{ color: C.red }}>{errors.type}</span>}
                    </div>

                    {/* المبلغ + الدورية */}
                    <div className="grid grid-cols-2 gap-3">
                        <div className="flex flex-col gap-1.5">
                            <label className={`${F.mono} text-[0.6rem] tracking-[2px] uppercase`} style={{ color: C.t4 }}>
                                // المبلغ (MAD)
                            </label>
                            <input type="number" min="0.01" step="100" value={data.amount}
                                onChange={(e) => setData('amount', e.target.value)}
                                className={`${F.mono} border px-3 py-2.5 text-[1.05rem] outline-none`}
                                style={{ background: C.card2, borderColor: errors.amount ? C.red : C.b, color: data.type === 'expense' ? C.red : C.cyan }} />
                            {errors.amount && <span className={`${F.mono} text-[0.62rem]`} style={{ color: C.red }}>{errors.amount}</span>}
                        </div>
                        <div className="flex flex-col gap-1.5">
                            <label className={`${F.mono} text-[0.6rem] tracking-[2px] uppercase`} style={{ color: C.t4 }}>
                                // الدورية
                            </label>
                            <div className="grid grid-cols-3 gap-1">
                                {['weekly', 'monthly', 'yearly'].map((v) => (
                                    <button key={v} type="button" onClick={() => setData('frequency', v)}
                                        className={`${F.ar} border py-2 text-[0.68rem] font-semibold transition-colors`}
                                        style={data.frequency === v
                                            ? { borderColor: C.green, color: C.void, background: C.green }
                                            : { borderColor: C.b, color: C.t3, background: C.card2 }}>
                                        {FREQUENCY_LABELS[v]}
                                    </button>
                                ))}
                            </div>
                            {errors.frequency && <span className={`${F.mono} text-[0.62rem]`} style={{ color: C.red }}>{errors.frequency}</span>}
                        </div>
                    </div>

                    {/* المكافئ الشهري التقريبي */}
                    {monthly > 0 && (
                        <div className={`${F.mono} text-[0.6rem]`} style={{ color: C.t4 }}>
                            ≈ {fmtMAD(monthly)} MAD شهريًا (تقديري — الرسمي في مؤشرات الصفحة)
                        </div>
                    )}

                    {/* الحساب + الفئة */}
                    <div className="flex flex-col gap-1.5">
                        <label className={`${F.mono} text-[0.6rem] tracking-[2px] uppercase`} style={{ color: C.t4 }}>
                            // الحساب المرتبط
                        </label>
                        <select value={data.account_id} onChange={(e) => setData('account_id', e.target.value)}
                            className={`${F.ar} border px-3 py-2.5 text-[0.82rem] outline-none`}
                            style={{ background: C.card2, borderColor: errors.account_id ? C.red : C.b, color: C.t1 }}>
                            <option value="">— اختر حسابًا —</option>
                            {accounts.map((a) => (
                                <option key={a.id} value={a.id}>{a.name} ({a.currency ?? 'MAD'})</option>
                            ))}
                        </select>
                        {errors.account_id && <span className={`${F.mono} text-[0.62rem]`} style={{ color: C.red }}>{errors.account_id}</span>}
                    </div>

                    <div className="flex flex-col gap-1.5">
                        <label className={`${F.mono} text-[0.6rem] tracking-[2px] uppercase`} style={{ color: C.t4 }}>
                            // الفئة
                        </label>
                        <CategoryPicker
                            value={data.category_id}
                            onChange={(id) => setData('category_id', id ?? '')}
                            categories={categories}
                            error={errors.category_id}
                            placeholder="اختر فئة الالتزام..."
                        />
                        {errors.category_id && <span className={`${F.mono} text-[0.62rem]`} style={{ color: C.red }}>{errors.category_id}</span>}
                    </div>

                    {/* البداية + النهاية الاختيارية */}
                    <div className="grid grid-cols-2 gap-3">
                        <div className="flex flex-col gap-1.5">
                            <label className={`${F.mono} text-[0.6rem] tracking-[2px] uppercase`} style={{ color: C.t4 }}>
                                // أول استحقاق
                            </label>
                            <input type="date" value={data.start_date} onChange={(e) => setData('start_date', e.target.value)}
                                className={`${F.mono} border px-3 py-2.5 text-[0.82rem] outline-none`}
                                style={{ background: C.card2, borderColor: errors.start_date ? C.red : C.b, color: C.t1 }} />
                            {errors.start_date && <span className={`${F.mono} text-[0.62rem]`} style={{ color: C.red }}>{errors.start_date}</span>}
                        </div>
                        <div className="flex flex-col gap-1.5">
                            <label className={`${F.mono} text-[0.6rem] tracking-[2px] uppercase`} style={{ color: C.t4 }}>
                                // ينتهي في (اختياري)
                            </label>
                            <input type="date" value={data.end_date} onChange={(e) => setData('end_date', e.target.value)}
                                className={`${F.mono} border px-3 py-2.5 text-[0.82rem] outline-none`}
                                style={{ background: C.card2, borderColor: errors.end_date ? C.red : C.b, color: C.t1 }} />
                            {errors.end_date && <span className={`${F.mono} text-[0.62rem]`} style={{ color: C.red }}>{errors.end_date}</span>}
                        </div>
                    </div>
                    {data.end_date && (
                        <div className={`${F.mono} text-[0.58rem]`} style={{ color: C.t3 }}>
                            تاريخ الانتهاء شامل — يوم الاستحقاق الأخير يُسجَّل قبل التوقف.
                        </div>
                    )}

                    {/* طريقة التسجيل — تلقائي أو اسألني (D1) */}
                    <div className="grid grid-cols-2 gap-1.5">
                        {[true, false].map((auto) => (
                            <button key={String(auto)} type="button" onClick={() => setData('auto_generate', auto)}
                                className="border p-2.5 text-start transition-colors"
                                style={data.auto_generate === auto
                                    ? { borderColor: `${C.green}88`, background: `${C.green}0d` }
                                    : { borderColor: C.b, background: C.card2 }}>
                                <div className={`${F.ar} text-[0.8rem] font-bold`} style={{ color: data.auto_generate === auto ? C.green : C.t2 }}>
                                    {auto ? 'سجّلها تلقائيًا' : 'اسألني عند الاستحقاق'}
                                </div>
                                <div className={`${F.ar} text-[0.62rem] mt-1 leading-5`} style={{ color: C.t4 }}>
                                    {auto ? 'تُنشأ المعاملة يوم الاستحقاق ويُخصم المبلغ من الرصيد'
                                        : 'لا يتغير الرصيد إلا بعد موافقتك — سجّل أو تجاوز'}
                                </div>
                            </button>
                        ))}
                    </div>

                    {/* معاينة أقرب 3 مواعيد — من الخادم حصرًا */}
                    <div className="border p-3" style={{ borderColor: C.b, background: C.card2 }}>
                        <div className="flex items-center justify-between mb-2">
                            <span className={`${F.ar} text-[0.7rem]`} style={{ color: C.t3 }}>أقرب 3 مواعيد</span>
                            <span className={`${F.mono} text-[0.55rem] tracking-[1px]`} style={{ color: C.t4 }}>
                                {previewing ? 'PREVIEW...' : 'FROM SERVER'}
                            </span>
                        </div>
                        {previewing ? (
                            <div className={`${F.mono} text-[0.65rem]`} style={{ color: C.t4 }}>جاري حساب المواعيد...</div>
                        ) : previewDates.length > 0 ? (
                            <div className="flex flex-wrap gap-2">
                                {previewDates.map((d, i) => (
                                    <span key={d} className={`${F.mono} text-[0.7rem] font-bold border px-2 py-1`}
                                        style={{ borderColor: `${C.green}44`, color: C.green, background: `${C.green}0d` }}>
                                        {i + 1}. {d}
                                    </span>
                                ))}
                            </div>
                        ) : (
                            <div className={`${F.mono} text-[0.65rem]`} style={{ color: C.t4 }}>
                                لا مواعيد قادمة ضمن حدود تاريخ الانتهاء
                            </div>
                        )}
                    </div>

                    {/* ملاحظات */}
                    <div className="flex flex-col gap-1.5">
                        <label className={`${F.mono} text-[0.6rem] tracking-[2px] uppercase`} style={{ color: C.t4 }}>
                            // ملاحظات (اختياري)
                        </label>
                        <textarea rows="2" value={data.notes} onChange={(e) => setData('notes', e.target.value)}
                            placeholder="مثال: كراء شقة الدار البيضاء — يُدفع أول كل شهر"
                            className={`${F.ar} border px-3 py-2.5 text-[0.78rem] outline-none resize-none`}
                            style={{ background: C.card2, borderColor: errors.notes ? C.red : C.b, color: C.t1 }} />
                        {errors.notes && <span className={`${F.mono} text-[0.62rem]`} style={{ color: C.red }}>{errors.notes}</span>}
                    </div>

                    {/* إشعار سياسة التعديل */}
                    {isEdit && (
                        <div className={`${F.ar} text-[0.62rem] border p-2.5`}
                            style={{ borderColor: `${C.amber}44`, color: C.amber, background: `${C.amber}0d` }}>
                            تعديل المبلغ/الحساب/الفئة يسري على الاستحقاقات القادمة فقط — المعاملات المسجلة وسجلها التاريخي لا يمسّها.
                            {selectedAccount && ` الحساب: ${selectedAccount.name}.`}
                        </div>
                    )}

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
                            {isEdit ? 'حفظ التعديلات' : 'إنشاء الالتزام'}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}
