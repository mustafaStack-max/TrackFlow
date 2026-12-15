// resources/js/Pages/Transfers.jsx
import { useMemo, useState } from 'react';
import { Head, useForm } from '@inertiajs/react';
import AuthenticatedLayout from '@/Layouts/AuthenticatedLayout';
import { COLORS as C, FONT as F } from '@/shared/lib/theme';
import { fmtMAD } from '@/shared/lib/format';
import { PageHeader, Btn, PlusIcon, IconButton, IcoEdit, IcoDel, StatsBar, ModalShell, ModalSubmit, ConfirmDeleteModal } from '@/shared/ui';

const PAGE_SIZE = 10;

/* ── icons ── */
const IcoSwap = (p) => (<svg width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" {...p}><path d="M3 7h12l-3-3M17 13H5l3 3" strokeLinecap="round" strokeLinejoin="round" /></svg>);
const IcoArrowLeft = (p) => (<svg width="13" height="13" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" {...p}><path d="M17 10H4m5-6l-6 6 6 6" strokeLinecap="round" strokeLinejoin="round" /></svg>);

function fmtDate(iso) {
    if (!iso) return '—';
    const [date, time] = iso.split(' ');
    const [y, m, d] = (date || '').split('-');
    return d && m && y ? `${d}/${m}/${y} ${time || ''}` : iso;
}
function toInputDatetime(iso) {
    const d = iso ? new Date(iso) : new Date();
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

const inputCls = `${F.ar} w-full border px-3 py-2 text-[0.8rem] outline-none transition-colors focus:border-[var(--focus-b)]`;
const inputStyle = { background: C.card2, borderColor: C.b, color: C.t1, '--focus-b': `${C.green}73` };
const Err = ({ msg }) => msg ? <div className={`${F.mono} text-[0.68rem] mt-1`} style={{ color: C.red }}>{msg}</div> : null;

export default function Transfers({ transfers = [], accounts = [] }) {
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [editing, setEditing] = useState(null);
    const [deleting, setDeleting] = useState(null);
    const [page, setPage] = useState(1);

    const { data, setData, post, put, delete: destroy, processing, errors, reset, clearErrors } = useForm({
        from_account_id: '',
        to_account_id: '',
        amount: '',
        fee: '',
        description: '',
        transfer_date: toInputDatetime(),
    });

    const stats = useMemo(() => {
        const total = transfers.reduce((s, t) => s + Number(t.amount), 0);
        const fees = transfers.reduce((s, t) => s + Number(t.fee || 0), 0);
        return { count: transfers.length, total, fees };
    }, [transfers]);

    const pageCount = Math.max(1, Math.ceil(transfers.length / PAGE_SIZE));
    const pageRows = transfers.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

    const openCreateModal = () => {
        setEditing(null);
        clearErrors();
        reset();
        setData({
            from_account_id: accounts[0]?.id ?? '',
            to_account_id: accounts[1]?.id ?? '',
            amount: '',
            fee: '',
            description: '',
            transfer_date: toInputDatetime(),
        });
        setIsModalOpen(true);
    };

    const openEditModal = (t) => {
        setEditing(t);
        clearErrors();
        setData({
            from_account_id: t.from_account?.id,
            to_account_id: t.to_account?.id,
            amount: t.amount,
            fee: t.fee || '',
            description: t.description || '',
            transfer_date: toInputDatetime(t.transfer_date),
        });
        setIsModalOpen(true);
    };

    const handleSubmit = (e) => {
        e.preventDefault();
        const payload = {
            ...data,
            fee: data.fee === '' ? null : data.fee,
            description: data.description || null,
        };
        const opts = { onSuccess: () => setIsModalOpen(false) };
        if (editing) put(route('transfers.update', editing.id), { ...opts, data: payload });
        else post(route('transfers.store'), { ...opts, data: payload });
    };

    const confirmDelete = () => {
        if (!deleting) return;
        destroy(route('transfers.destroy', deleting.id), {
            preserveScroll: true,
            onSuccess: () => setDeleting(null),
        });
    };

    const fromAcc = accounts.find(a => a.id === Number(data.from_account_id));
    const balanceAfter = fromAcc && data.amount !== ''
        ? Number(fromAcc.balance) - Number(data.amount || 0) - Number(data.fee || 0)
        : null;

    return (
        <AuthenticatedLayout>
            <Head title="التحويلات بين الحسابات" />
            <div dir="rtl" className="flex flex-col gap-6">
                {/* ★ HEADER — نمط موحّد */}
                <PageHeader
                    title="التحويلات بين الحسابات"
                    subtitle="سحب من البنك إلى المحفظة — تتحرك الأرصدة وتبقى خارج الإحصائيات"
                    actions={
                        <Btn onClick={openCreateModal} icon={<PlusIcon />}>تحويل جديد</Btn>
                    }
                />

                {/* لماذا هذه الصفحة — توضيح العزل للمستخدم */}
                <div className="border px-5 py-3.5" style={{ background: `${C.cyan}0a`, borderColor: `${C.cyan}33` }}>
                    <div className={`${F.ar} text-[0.75rem] leading-6`} style={{ color: C.t2 }}>
                        <span style={{ color: C.cyan, fontWeight: 700 }}>التحويل ليس مصروفًا.</span>{' '}
                        سحب النقود من البنك إلى المحفظة حركة بين جيوبك — تُسجَّل هنا فتتحرك الأرصدة فورًا،
                        وتبقى خارج الاستهلاك الشهري والميزانيات والتحليلات نهائيًا.
                    </div>
                </div>

                {/* SUMMARY — شبكة النقاط الموحّدة */}
                <StatsBar cols={3} items={[
                    { label: 'عدد التحويلات', v: stats.count, dot: C.cyan, kind: 'count' },
                    { label: 'إجمالي المُحوَّل', v: stats.total, dot: C.gold, kind: 'mad' },
                    { label: 'إجمالي الرسوم', v: stats.fees, dot: C.amber, kind: 'mad', color: Number(stats.fees) > 0 ? C.amber : C.t1 },
                ]} />

                {/* TABLE */}
                <div className="border overflow-hidden" style={{ background: C.card, borderColor: C.b }}>
                    <div className="overflow-x-auto">
                        <table className="w-full text-right">
                            <thead>
                                <tr className={`${F.mono} text-[0.62rem] tracking-[1px]`} style={{ background: C.card2, color: C.t3 }}>
                                    <th className="px-4 py-2.5 font-normal">#</th>
                                    <th className="px-4 py-2.5 font-normal">من حساب</th>
                                    <th className="px-4 py-2.5 font-normal">إلى حساب</th>
                                    <th className="px-4 py-2.5 font-normal">الوصف</th>
                                    <th className="px-4 py-2.5 font-normal">المبلغ</th>
                                    <th className="px-4 py-2.5 font-normal">الرسوم</th>
                                    <th className="px-4 py-2.5 font-normal">التاريخ</th>
                                    <th className="px-4 py-2.5 font-normal">إجراءات</th>
                                </tr>
                            </thead>
                            <tbody>
                                {pageRows.map((t, i) => (
                                    <tr key={t.id} className="border-t transition-colors hover:bg-[var(--row-hover)]"
                                        style={{ borderColor: C.b, '--row-hover': C.greenTrace }}>
                                        <td className={`${F.mono} px-4 py-2.5 text-[0.72rem]`} style={{ color: C.t4 }}>{(page - 1) * PAGE_SIZE + i + 1}</td>
                                        <td className="px-4 py-2.5">
                                            <span className={`${F.mono} text-[0.72rem]`} style={{ color: t.from_account?.color_hex || C.red }}>
                                                {t.from_account?.name || '—'}
                                            </span>
                                        </td>
                                        <td className="px-4 py-2.5">
                                            <span className="flex items-center gap-1.5">
                                                <span className={`${F.mono} text-[0.72rem]`} style={{ color: t.to_account?.color_hex || C.green }}>
                                                    {t.to_account?.name || '—'}
                                                </span>
                                                <IcoArrowLeft width="11" height="11" style={{ color: C.t4 }} />
                                            </span>
                                        </td>
                                        <td className={`${F.ar} px-4 py-2.5 text-[0.76rem]`} style={{ color: C.t2 }}>{t.description || '—'}</td>
                                        <td className={`${F.mono} px-4 py-2.5 text-[0.75rem] font-semibold`} style={{ color: C.cyan }}>
                                            {fmtMAD(t.amount)}
                                        </td>
                                        <td className={`${F.mono} px-4 py-2.5 text-[0.72rem]`} style={{ color: Number(t.fee) > 0 ? C.amber : C.t4 }}>
                                            {Number(t.fee) > 0 ? fmtMAD(t.fee) : '—'}
                                        </td>
                                        <td className={`${F.mono} px-4 py-2.5 text-[0.7rem]`} style={{ color: C.t3 }}>{fmtDate(t.transfer_date)}</td>
                                        <td className="px-4 py-2.5">
                                            <div className="flex gap-1.5">
                                                <IconButton hover="gold" title="تعديل" onClick={() => openEditModal(t)}>
                                                    <IcoEdit />
                                                </IconButton>
                                                <IconButton hover="red" title="حذف" onClick={() => setDeleting(t)}>
                                                    <IcoDel />
                                                </IconButton>
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                                {pageRows.length === 0 && (
                                    <tr>
                                        <td colSpan={8} className={`${F.mono} text-center py-10 text-[0.7rem] tracking-[2px]`} style={{ color: C.t4 }}>
                                            // لا توجد تحويلات بعد — سجّل أول سحب من البنك //
                                        </td>
                                    </tr>
                                )}
                            </tbody>
                        </table>
                    </div>
                    {pageCount > 1 && (
                        <div className="flex items-center justify-between px-4 py-3 border-t" style={{ borderColor: C.b }}>
                            <span className={`${F.mono} text-[0.65rem]`} style={{ color: C.t4 }}>
                                صفحة {page} من {pageCount} — {transfers.length} تحويل
                            </span>
                            <div className="flex gap-1.5">
                                <button type="button" disabled={page === 1} onClick={() => setPage(p => p - 1)}
                                    className={`${F.mono} px-3 py-1 border text-[0.7rem] transition-colors disabled:opacity-30 disabled:cursor-not-allowed`}
                                    style={{ borderColor: C.b, color: C.t2 }}>السابق</button>
                                <button type="button" disabled={page === pageCount} onClick={() => setPage(p => p + 1)}
                                    className={`${F.mono} px-3 py-1 border text-[0.7rem] transition-colors disabled:opacity-30 disabled:cursor-not-allowed`}
                                    style={{ borderColor: C.b, color: C.t2 }}>التالي</button>
                            </div>
                        </div>
                    )}
                </div>

                {/* ══ MODAL — هيكل موحّد ══ */}
                {isModalOpen && (
                    <ModalShell open onClose={() => setIsModalOpen(false)}
                        title={editing ? 'تعديل تحويل' : 'تحويل جديد'} maxWidth="480px">
                            <form onSubmit={handleSubmit} className="p-5 flex flex-col gap-4">
                                {/* FROM */}
                                <div>
                                    <label className={`${F.mono} text-[0.65rem] tracking-[2px] uppercase block mb-1.5`} style={{ color: C.t3 }}>// من حساب (المصدر)</label>
                                    <select value={data.from_account_id} onChange={(e) => setData('from_account_id', e.target.value)} className={inputCls} style={inputStyle} required>
                                        <option value="" disabled>اختر حساب المصدر</option>
                                        {accounts.map(a => <option key={a.id} value={a.id}>{a.name} — {fmtMAD(a.balance)} MAD</option>)}
                                    </select>
                                    <Err msg={errors.from_account_id} />
                                </div>

                                {/* زر عكس الاتجاه */}
                                <div className="flex justify-center">
                                    <button type="button"
                                        onClick={() => setData({ from_account_id: data.to_account_id, to_account_id: data.from_account_id })}
                                        title="عكس الاتجاه"
                                        className="flex h-8 w-8 items-center justify-center border transition-all hover:rotate-180 duration-300"
                                        style={{ borderColor: C.b, color: C.cyan }}>
                                        <IcoSwap width="15" height="15" />
                                    </button>
                                </div>

                                {/* TO */}
                                <div>
                                    <label className={`${F.mono} text-[0.65rem] tracking-[2px] uppercase block mb-1.5`} style={{ color: C.t3 }}>// إلى حساب (المستقبِل)</label>
                                    <select value={data.to_account_id} onChange={(e) => setData('to_account_id', e.target.value)} className={inputCls} style={inputStyle} required>
                                        <option value="" disabled>اختر حساب المستقبِل</option>
                                        {accounts.filter(a => a.id !== Number(data.from_account_id)).map(a => <option key={a.id} value={a.id}>{a.name} — {fmtMAD(a.balance)} MAD</option>)}
                                    </select>
                                    <Err msg={errors.to_account_id} />
                                </div>

                                <div className="grid grid-cols-[1fr_110px] gap-3">
                                    <div>
                                        <label className={`${F.mono} text-[0.65rem] tracking-[2px] uppercase block mb-1.5`} style={{ color: C.t3 }}>// المبلغ (MAD)</label>
                                        <input type="number" min="0" step="0.01" value={data.amount} onChange={(e) => setData('amount', e.target.value)}
                                            placeholder="0.00" className={inputCls}
                                            style={{ ...inputStyle, fontFamily: 'Share Tech Mono', color: C.cyan, fontSize: '1rem', borderColor: errors.amount ? C.red : C.b }} required />
                                        <Err msg={errors.amount} />
                                    </div>
                                    <div>
                                        <label className={`${F.mono} text-[0.65rem] tracking-[2px] uppercase block mb-1.5`} style={{ color: C.t3 }}>// الرسوم</label>
                                        <input type="number" min="0" step="0.01" value={data.fee} onChange={(e) => setData('fee', e.target.value)}
                                            placeholder="0.00" className={inputCls}
                                            style={{ ...inputStyle, fontFamily: 'Share Tech Mono' }} />
                                        <Err msg={errors.fee} />
                                    </div>
                                </div>

                                <div>
                                    <label className={`${F.mono} text-[0.65rem] tracking-[2px] uppercase block mb-1.5`} style={{ color: C.t3 }}>// الوصف</label>
                                    <input type="text" value={data.description} onChange={(e) => setData('description', e.target.value)}
                                        placeholder="مثال: سحب من الصرّاف..." className={inputCls} style={{ ...inputStyle, borderColor: errors.description ? C.red : C.b }} />
                                    <Err msg={errors.description} />
                                </div>

                                <div>
                                    <label className={`${F.mono} text-[0.65rem] tracking-[2px] uppercase block mb-1.5`} style={{ color: C.t3 }}>// التاريخ والوقت</label>
                                    <input type="datetime-local" value={data.transfer_date} onChange={(e) => setData('transfer_date', e.target.value)}
                                        className={inputCls} style={{ ...inputStyle, fontFamily: 'Share Tech Mono', borderColor: errors.transfer_date ? C.red : C.b }} required />
                                    <Err msg={errors.transfer_date} />
                                </div>

                                {/* معاينة الأثر قبل الحفظ */}
                                {balanceAfter !== null && !isNaN(balanceAfter) && (
                                    <div className="border px-4 py-3" style={{ borderColor: `${C.cyan}33`, background: `${C.cyan}0a` }}>
                                        <div className={`${F.mono} text-[0.62rem] tracking-[1.5px] mb-2`} style={{ color: C.t4 }}>// معاينة الأثر</div>
                                        <div className="flex items-center justify-between text-[0.72rem]">
                                            <span className={F.ar} style={{ color: C.t3 }}>رصيد المصدر بعد التحويل</span>
                                            <span className={F.mono} style={{ color: balanceAfter < 0 ? C.red : C.t1, fontWeight: 700 }}>
                                                {fmtMAD(balanceAfter)} MAD
                                            </span>
                                        </div>
                                        {balanceAfter < 0 && (
                                            <div className={`${F.ar} mt-1.5 text-[0.7rem]`} style={{ color: C.red }}>
                                                ⚠ الرصيد غير كافٍ — سيُرفض الحفظ.
                                            </div>
                                        )}
                                    </div>
                                )}

                                <ModalSubmit processing={processing} busyLabel="// جارٍ التنفيذ...">
                                    // تنفيذ التحويل //
                                </ModalSubmit>
                            </form>
                    </ModalShell>
                )}

                {/* ══ تأكيد الحذف — مودال موحّد بدل confirm() ══ */}
                <ConfirmDeleteModal
                    open={!!deleting}
                    onClose={() => setDeleting(null)}
                    onConfirm={confirmDelete}
                    subject={deleting ? `${deleting.from_account?.name || '—'} ← ${deleting.to_account?.name || '—'} (${fmtMAD(deleting.amount)} MAD)` : ''}
                    message="هل تريد حذف هذا التحويل؟"
                    warning="سيُرجع المبلغ إلى الحساب المصدر ولا يمكن التراجع عن هذا الإجراء."
                />
            </div>
        </AuthenticatedLayout>
    );
}
