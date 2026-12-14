import { Head, router } from '@inertiajs/react';
import { useState } from 'react';
import AuthenticatedLayout from '@/Layouts/AuthenticatedLayout';
import { COLORS as C, FONT as F } from '@/shared/lib/theme';
import { fmtMAD } from '@/shared/lib/format';
import GoalModal from '@/Components/Goals/GoalModal';
import ContributeModal from '@/Components/Goals/ContributeModal';
import ConfirmModal from '@/Components/Goals/ConfirmModal';

const IcoPlus = (p) => (<svg width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" {...p}><path d="M10 4v12M4 10h12" strokeLinecap="round" /></svg>);
const IcoEdit = (p) => (<svg width="12" height="12" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.4" {...p}><path d="M14 2l4 4-10 10H4v-4L14 2z" strokeLinejoin="round" /></svg>);
const IcoDel = (p) => (<svg width="12" height="12" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" {...p}><path d="M4 6h12M8 6V4h4v2M5 6l1 11h8l1-11" strokeLinecap="round" strokeLinejoin="round" /></svg>);
const IcoDrop = (p) => (<svg width="12" height="12" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" {...p}><path d="M10 2v12m0 0l-3.5-3.5M10 14l3.5-3.5M4 17h12" strokeLinecap="round" strokeLinejoin="round" /></svg>);

const STATUS = {
    completed: { label: 'مكتمل', color: C.green },
    on_track: { label: 'في الموعد', color: C.cyan },
    behind: { label: 'متأخر عن الإيقاع', color: C.amber },
    overdue: { label: 'تجاوز الموعد', color: C.red },
};

function GoalCard({ g, onEdit, onDelete, onContribute }) {
    const st = STATUS[g.status] ?? STATUS.on_track;
    const width = Math.min(g.pct, 100);

    return (
        <div className="relative overflow-hidden border p-4 transition-all duration-200 hover:-translate-y-px"
            style={{ background: C.card, borderColor: C.b }}>
            <div className="absolute top-0 left-0 right-0 h-[2px]" style={{ background: g.color }} />
            <div className="flex items-start justify-between gap-2 mt-1 mb-3">
                <div className="flex items-center gap-2 min-w-0">
                    <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: g.color }} />
                    <span className={`${F.ar} text-[0.85rem] font-bold truncate`} style={{ color: C.t1 }}>{g.name}</span>
                    {g.account && (
                        <span className={`${F.mono} text-[0.52rem] tracking-[1px] border px-1.5 py-0.5 shrink-0`}
                            style={{ borderColor: `${C.cyan}55`, color: C.cyan, background: `${C.cyan}0d` }}>
                            {g.account.name}
                        </span>
                    )}
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                    {g.status !== 'completed' && (
                        <button type="button" title="إيداع" onClick={() => onContribute(g)}
                            className="flex h-7 w-7 items-center justify-center border transition-colors"
                            style={{ borderColor: C.b, color: C.t3 }}
                            onMouseEnter={(e) => { e.currentTarget.style.color = C.cyan; e.currentTarget.style.borderColor = `${C.cyan}66`; }}
                            onMouseLeave={(e) => { e.currentTarget.style.color = C.t3; e.currentTarget.style.borderColor = C.b; }}>
                            <IcoDrop />
                        </button>
                    )}
                    <button type="button" title="تعديل" onClick={() => onEdit(g)}
                        className="flex h-7 w-7 items-center justify-center border transition-colors"
                        style={{ borderColor: C.b, color: C.t3 }}
                        onMouseEnter={(e) => { e.currentTarget.style.color = C.gold; e.currentTarget.style.borderColor = `${C.gold}66`; }}
                        onMouseLeave={(e) => { e.currentTarget.style.color = C.t3; e.currentTarget.style.borderColor = C.b; }}>
                        <IcoEdit />
                    </button>
                    <button type="button" title="حذف" onClick={() => onDelete(g)}
                        className="flex h-7 w-7 items-center justify-center border transition-colors"
                        style={{ borderColor: C.b, color: C.t3 }}
                        onMouseEnter={(e) => { e.currentTarget.style.color = C.red; e.currentTarget.style.borderColor = `${C.red}66`; }}
                        onMouseLeave={(e) => { e.currentTarget.style.color = C.t3; e.currentTarget.style.borderColor = C.b; }}>
                        <IcoDel />
                    </button>
                </div>
            </div>
            <div className="h-2 overflow-hidden rounded-full mb-2" style={{ background: `${st.color}14` }}>
                <div className="h-full rounded-full transition-all duration-700"
                    style={{ width: `${width}%`, background: `linear-gradient(90deg, ${g.color}, ${st.color})` }} />
            </div>
            <div className="flex items-baseline justify-between mb-1">
                <span className={`${F.mono} text-[0.85rem] font-bold`} style={{ color: C.t1 }}>
                    {fmtMAD(g.saved_amount)} <span className="text-[0.55rem] font-normal" style={{ color: C.t4 }}>/ {fmtMAD(g.target_amount)}</span>
                </span>
                <span className={`${F.mono} text-[0.75rem] font-bold border px-2 py-0.5`}
                    style={{ borderColor: `${st.color}55`, color: st.color, background: `${st.color}0d` }}>
                    {g.pct}%
                </span>
            </div>
            <div className={`${F.mono} text-[0.6rem] flex justify-between`} style={{ color: C.t3 }}>
                <span>متبقي: {fmtMAD(g.remaining)}</span>
                {g.days_left !== null ? <span>{g.days_left} يوم</span> : <span>بلا موعد</span>}
            </div>
            {g.status === 'behind' && g.required_pace > 0 && (
                <div className={`${F.ar} text-[0.65rem] mt-2 border p-1.5`}
                    style={{ borderColor: `${C.amber}44`, color: C.amber, background: `${C.amber}0d` }}>
                    ⏳ الإيقاع المطلوب: ~{fmtMAD(g.required_pace)} MAD/شهر للوصول في الموعد
                </div>
            )}
            {g.status === 'overdue' && (
                <div className={`${F.ar} text-[0.65rem] mt-2 border p-1.5`}
                    style={{ borderColor: `${C.red}44`, color: C.red, background: `${C.red}0d` }}>
                    ⚠ تجاوز الموعد النهائي — راجع الهدف أو مدّده
                </div>
            )}
            {g.status === 'completed' && (
                <div className={`${F.ar} text-[0.65rem] mt-2 border p-1.5`}
                    style={{ borderColor: `${C.green}44`, color: C.green, background: `${C.green}0d` }}>
                    ✓ اكتمل في {g.completed_at}
                </div>
            )}
        </div>
    );
}

export default function Goals({ goals = [], totals = {}, accounts = [] }) {
    const [modalOpen, setModalOpen] = useState(false);
    const [editing, setEditing] = useState(null);
    const [deleting, setDeleting] = useState(null);
    const [contributing, setContributing] = useState(null);

    const openCreate = () => { setEditing(null); setModalOpen(true); };
    const openEdit = (g) => { setEditing(g); setModalOpen(true); };

    return (
        <AuthenticatedLayout>
            <Head title="الأهداف المالية" />
            <div dir="rtl" className="flex flex-col gap-6">

                {/* ★ HEADER */}
                <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                        <h1 className={`${F.ar} text-[1.35rem] font-bold`} style={{ color: C.t1 }}>الأهداف المالية</h1>
                        <p className={`${F.ar} mt-1 text-[0.82rem]`} style={{ color: C.t3 }}>
                            حدّد هدفك، وادّخر بإيقاع، وتابِع تقدمك حتى الوصول
                        </p>
                    </div>
                    <button type="button" onClick={openCreate}
                        className="flex items-center gap-2 rounded-md px-4 py-2.5 text-[0.82rem] font-bold transition-all hover:brightness-110"
                        style={{ background: C.green, color: C.void }}>
                        <IcoPlus /> هدف جديد
                    </button>
                </div>

                {/* ★ STATS */}
                <div className="grid grid-cols-2 overflow-hidden rounded-lg border md:grid-cols-5"
                    style={{ background: C.card, borderColor: C.b }}>
                    {[
                        { l: 'أهداف نشطة', v: totals.active ?? 0, dot: C.cyan, isCount: true },
                        { l: 'مكتملة', v: totals.completed ?? 0, dot: C.green, isCount: true },
                        { l: 'إجمالي المستهدف', v: totals.total_target ?? 0, dot: C.gold },
                        { l: 'إجمالي المدخر', v: totals.total_saved ?? 0, dot: C.cyan },
                        { l: 'التقدم الكلي', v: `${totals.overall_pct ?? 0}%`, dot: C.amber, isText: true },
                    ].map((x, i) => (
                        <div key={x.l} className="p-4" style={{ borderInlineStart: i ? `1px solid ${C.b}` : undefined }}>
                            <div className="flex items-center gap-1.5">
                                <span className="h-1.5 w-1.5 rounded-full" style={{ background: x.dot }} />
                                <span className={`${F.ar} text-[0.75rem]`} style={{ color: C.t4 }}>{x.l}</span>
                            </div>
                            <div className="mt-1.5 flex items-baseline gap-1.5">
                                <span className={`${F.mono} text-[1.2rem] font-bold`} style={{ color: C.t1 }}>
                                    {x.isCount ? x.v : fmtMAD(x.v ?? 0)}
                                </span>
                                {!x.isCount && !x.isText && (
                                    <span className={`${F.mono} text-[0.6rem]`} style={{ color: C.t4 }}>MAD</span>
                                )}
                            </div>
                        </div>
                    ))}
                </div>

                {/* CARDS / EMPTY */}
                {goals.length === 0 ? (
                    <div className="border-2 border-dashed p-14 text-center" style={{ borderColor: `${C.b}80` }}>
                        <div className={`${F.mono} text-[0.75rem] tracking-[2px]`} style={{ color: C.t4 }}>
                            // لا توجد أهداف بعد — ابدأ بتحويل حلم إلى خطة //
                        </div>
                        <button type="button" onClick={openCreate}
                            className="mt-4 inline-flex items-center gap-2 rounded-md px-5 py-2.5 text-[0.82rem] font-bold transition-all hover:brightness-110"
                            style={{ background: C.green, color: C.void }}>
                            <IcoPlus /> أنشئ أول هدف
                        </button>
                    </div>
                ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                        {goals.map((g) => (
                            <GoalCard key={g.uuid} g={g} onEdit={openEdit} onDelete={setDeleting} onContribute={setContributing} />
                        ))}
                    </div>
                )}

                <GoalModal open={modalOpen} onClose={() => setModalOpen(false)} goal={editing} accounts={accounts} />
                <ContributeModal goal={contributing} onClose={() => setContributing(null)} />
                <ConfirmModal goal={deleting} onClose={() => setDeleting(null)} />
            </div>
        </AuthenticatedLayout>
    );
}
