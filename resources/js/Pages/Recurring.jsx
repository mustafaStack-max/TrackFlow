import { Head, router } from '@inertiajs/react';
import { useMemo, useState } from 'react';
import AuthenticatedLayout from '@/Layouts/AuthenticatedLayout';
import { COLORS as C, FONT as F } from '@/shared/lib/theme';
import { fmtMAD, todayIso } from '@/shared/lib/format';
import {
    FREQUENCY_LABELS, TYPE_LABELS, TYPE_ARROW, RULE_STATUS, OCC_STATUS,
    daysUntil, dueLabel, canApproveOcc, canSkipOcc, isRuleInactiveTab,
} from '@/shared/lib/recurring';
import RecurringModal from '@/Components/Recurring/RecurringModal';
import ConfirmModal from '@/Components/Recurring/ConfirmModal';

const IcoPlus = (p) => (<svg width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" {...p}><path d="M10 4v12M4 10h12" strokeLinecap="round" /></svg>);
const IcoEdit = (p) => (<svg width="12" height="12" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.4" {...p}><path d="M14 2l4 4-10 10H4v-4L14 2z" strokeLinejoin="round" /></svg>);
const IcoDel = (p) => (<svg width="12" height="12" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" {...p}><path d="M4 6h12M8 6V4h4v2M5 6l1 11h8l1-11" strokeLinecap="round" strokeLinejoin="round" /></svg>);
const IcoCheck = (p) => (<svg width="13" height="13" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" {...p}><path d="M4 10l4 4 8-9" strokeLinecap="round" strokeLinejoin="round" /></svg>);
const IcoSkip = (p) => (<svg width="13" height="13" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" {...p}><path d="M5 5l10 10M15 5L5 15" strokeLinecap="round" /></svg>);

/* ── بطاقة استحقاق في صندوق «تحتاج إجراءك» ── */
function OccurrenceCard({ occ }) {
    const [busy, setBusy] = useState(false);
    const st = OCC_STATUS[occ.status] ?? OCC_STATUS.pending;
    const color = C[st.color] ?? C.t4;
    const typeColor = occ.type === 'income' ? C.cyan : C.red;

    const approve = () => {
        setBusy(true);
        router.post(route('recurring-occurrences.approve', occ.id), {}, {
            preserveScroll: true,
            onFinish: () => setBusy(false),
        });
    };
    const skip = () => {
        setBusy(true);
        router.post(route('recurring-occurrences.skip', occ.id), {}, {
            preserveScroll: true,
            onFinish: () => setBusy(false),
        });
    };

    return (
        <div className="flex flex-wrap items-center justify-between gap-3 border p-3"
            style={{ borderColor: `${color}44`, background: `${color}0a` }}>
            <div className="flex min-w-0 flex-col gap-1">
                <div className="flex items-center gap-2">
                    <span className={`${F.ar} text-[0.85rem] font-bold truncate`} style={{ color: C.t1 }}>
                        {occ.rule?.name ?? 'التزام'}
                    </span>
                    <span className={`${F.mono} text-[0.62rem] font-bold border px-1.5 py-0.5 shrink-0`}
                        style={{ borderColor: `${typeColor}55`, color: typeColor, background: `${typeColor}0d` }}>
                        {TYPE_ARROW[occ.type] ?? '↓'} {fmtMAD(occ.amount)} {occ.currency}
                    </span>
                </div>
                <div className={`${F.mono} text-[0.6rem] flex flex-wrap items-center gap-x-2`} style={{ color: C.t3 }}>
                    <span style={{ color }}>استحقاق {occ.due_date}</span>
                    <span>·</span>
                    <span>{occ.account_name}</span>
                    <span>·</span>
                    <span>{occ.category_name}</span>
                </div>
                {occ.status === 'needs_review' && (
                    <div className={`${F.ar} text-[0.6rem]`} style={{ color: C.amber }}>
                        استحقاق فائت أقدم من أسبوعين — سجّله بتاريخه الأصلي أو تجاوزه.
                    </div>
                )}
                {occ.status === 'failed' && (
                    <div className={`${F.ar} text-[0.6rem]`} style={{ color: C.red }}>
                        فشل التسجيل: {occ.failure_reason ?? 'سبب غير معروف'} — سجّلها يدويًا من المعاملات أو تجاوزها.
                    </div>
                )}
            </div>
            <div className="flex items-center gap-2 shrink-0">
                {canApproveOcc(occ.status) && (
                    <button type="button" disabled={busy} onClick={approve}
                        className="flex items-center gap-1.5 border px-3 py-2 text-[0.72rem] font-bold transition-all hover:brightness-110 disabled:opacity-40"
                        style={{ borderColor: `${C.green}88`, color: C.green, background: `${C.green}0d` }}>
                        <IcoCheck /> سجّل المعاملة
                    </button>
                )}
                {canSkipOcc(occ.status) && (
                    <button type="button" disabled={busy} onClick={skip}
                        className="flex items-center gap-1.5 border px-3 py-2 text-[0.72rem] font-bold transition-colors hover:bg-white/[0.04] disabled:opacity-40"
                        style={{ borderColor: C.b, color: C.t3 }}>
                        <IcoSkip /> تجاوز
                    </button>
                )}
            </div>
        </div>
    );
}

/* ── بطاقة قاعدة التزام ── */
function RuleCard({ r, today, onEdit, onDelete, onToggle, busy }) {
    const st = RULE_STATUS[r.status] ?? RULE_STATUS.active;
    const stColor = C[st.color] ?? C.t4;
    const typeColor = r.type === 'income' ? C.cyan : C.red;
    const dueDays = daysUntil(r.next_due_at, today);

    return (
        <div className="relative overflow-hidden border p-4 transition-all duration-200 hover:-translate-y-px"
            style={{ background: C.card, borderColor: C.b }}>
            <div className="absolute top-0 left-0 right-0 h-[2px]" style={{ background: r.category?.color_hex ?? C.green }} />
            <div className="flex items-start justify-between gap-2 mt-1 mb-3">
                <div className="flex items-center gap-2 min-w-0">
                    <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: r.category?.color_hex ?? C.green }} />
                    <span className={`${F.ar} text-[0.85rem] font-bold truncate`} style={{ color: C.t1 }}>{r.name}</span>
                    <span className={`${F.mono} text-[0.52rem] tracking-[1px] border px-1.5 py-0.5 shrink-0`}
                        style={{ borderColor: `${typeColor}55`, color: typeColor, background: `${typeColor}0d` }}>
                        {TYPE_ARROW[r.type]} {TYPE_LABELS[r.type]}
                    </span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                    <button type="button" title={r.is_active ? 'إيقاف مؤقت' : 'استئناف'} disabled={busy} onClick={() => onToggle(r)}
                        className={`flex items-center justify-center border transition-colors ${busy ? 'opacity-40' : ''}`}
                        style={{ borderColor: C.b, color: r.is_active ? C.amber : C.green, padding: '0.45rem 0.55rem' }}>
                        <SwitchGlyph on={r.is_active} />
                    </button>
                    <button type="button" title="تعديل" onClick={() => onEdit(r)}
                        className="flex h-7 w-7 items-center justify-center border transition-colors"
                        style={{ borderColor: C.b, color: C.t3 }}
                        onMouseEnter={e => { e.currentTarget.style.color = C.gold; e.currentTarget.style.borderColor = `${C.gold}66`; }}
                        onMouseLeave={e => { e.currentTarget.style.color = C.t3; e.currentTarget.style.borderColor = C.b; }}>
                        <IcoEdit />
                    </button>
                    <button type="button" title="حذف" onClick={() => onDelete(r)}
                        className="flex h-7 w-7 items-center justify-center border transition-colors"
                        style={{ borderColor: C.b, color: C.t3 }}
                        onMouseEnter={e => { e.currentTarget.style.color = C.red; e.currentTarget.style.borderColor = `${C.red}66`; }}
                        onMouseLeave={e => { e.currentTarget.style.color = C.t3; e.currentTarget.style.borderColor = C.b; }}>
                        <IcoDel />
                    </button>
                </div>
            </div>

            <div className="flex items-baseline justify-between mb-1">
                <span className={`${F.mono} text-[1rem] font-bold`} style={{ color: C.t1 }}>
                    {fmtMAD(r.amount)} <span className="text-[0.55rem] font-normal" style={{ color: C.t4 }}>{r.currency} / {FREQUENCY_LABELS[r.frequency]}</span>
                </span>
                <span className={`${F.mono} text-[0.62rem] border px-2 py-0.5`}
                    style={{ borderColor: `${stColor}55`, color: stColor, background: `${stColor}0d` }}>
                    {st.label}
                </span>
            </div>

            <div className={`${F.mono} text-[0.6rem] flex flex-wrap items-center gap-x-2`} style={{ color: C.t3 }}>
                <span>{r.category?.name ?? '—'}</span>
                <span>·</span>
                <span>{r.account?.name ?? '—'}</span>
                <span>·</span>
                <span>{r.auto_generate ? 'تلقائي' : 'اسألني'}</span>
            </div>

            <div className="flex items-center justify-between mt-2">
                <span className={`${F.mono} text-[0.6rem]`} style={{ color: C.t4 }}>
                    {r.is_active && r.next_due_at
                        ? `القادم: ${r.next_due_at} (${dueLabel(dueDays)})`
                        : r.end_date ? `انتهى في ${r.end_date}` : 'موقوف'}
                </span>
                {r.open_occurrences > 0 && (
                    <span className={`${F.mono} text-[0.58rem] border px-1.5 py-0.5`}
                        style={{ borderColor: `${C.amber}55`, color: C.amber, background: `${C.amber}0d` }}>
                        +{r.open_occurrences} بانتظار قرارك
                    </span>
                )}
            </div>

            {r.status === 'suspended' && r.suspended_reason && (
                <div className={`${F.ar} text-[0.62rem] mt-2 border p-1.5`}
                    style={{ borderColor: `${C.amber}44`, color: C.amber, background: `${C.amber}0d` }}>
                    عُلّق تلقائيًا: {r.suspended_reason}
                </div>
            )}
        </div>
    );
}

/* مفتاح إيقاف/استئناف صغير (أيقوني) — بلا أيقونات إيموجي */
function SwitchGlyph({ on }) {
    return on
        ? (<svg width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M4 4v12M16 4v12M7 10h6M7 10l2.5-2.5M7 10l2.5 2.5M13 10l-2.5-2.5M13 10l-2.5 2.5" strokeLinecap="round" strokeLinejoin="round" /></svg>)
        : (<svg width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M6 5v10l4-2.5V5L6 5zm8 0v10" strokeLinecap="round" strokeLinejoin="round" /></svg>);
}

export default function Recurring({ rules = [], totals = {}, occurrences = [], accounts = [], categories = [], suggestions = [] }) {
    const [modalOpen, setModalOpen] = useState(false);
    const [editing, setEditing] = useState(null);
    const [prefill, setPrefill] = useState(null);
    const [deleting, setDeleting] = useState(null);
    const [tab, setTab] = useState('active'); // active | inactive
    const [busyToggle, setBusyToggle] = useState(null);
    const [hiddenSuggestions, setHiddenSuggestions] = useState([]); // حالة جلسة فقط (§12)
    const today = todayIso();

    const actionCount = (totals.pending_count ?? 0) + (totals.needs_review_count ?? 0);
    const needsActionCount = occurrences.length;

    const openCreate = () => { setEditing(null); setPrefill(null); setModalOpen(true); };
    const openEdit = (r) => { setPrefill(null); setEditing(r); setModalOpen(true); };
    const openFromSuggestion = (s) => { setEditing(null); setPrefill(s); setModalOpen(true); };

    const toggleRule = (r) => {
        setBusyToggle(r.uuid);
        router.post(route('recurring.toggle', r.uuid), {}, {
            preserveScroll: true,
            onFinish: () => setBusyToggle(null),
        });
    };

    const dismissSuggestion = (s) => {
        setHiddenSuggestions((prev) => [...prev, s.name]);
    };

    const visibleSuggestions = useMemo(
        () => suggestions.filter((s) => !hiddenSuggestions.includes(s.name)),
        [suggestions, hiddenSuggestions],
    );

    const activeRules = rules.filter((r) => !isRuleInactiveTab(r.status));
    const inactiveRules = rules.filter((r) => isRuleInactiveTab(r.status));
    const shownRules = tab === 'active' ? activeRules : inactiveRules;

    return (
        <AuthenticatedLayout>
            <Head title="الالتزامات المتكررة" />
            <div dir="rtl" className="flex flex-col gap-6">

                {/* ★ HEADER */}
                <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                        <h1 className={`${F.ar} text-[1.35rem] font-bold`} style={{ color: C.t1 }}>الالتزامات المتكررة</h1>
                        <p className={`${F.ar} mt-1 text-[0.82rem]`} style={{ color: C.t3 }}>
                            كراء المنزل، الاشتراكات، الأقساط — ثبّتها مرة وسجّلْها وحدها كل مرة
                        </p>
                    </div>
                    <button type="button" onClick={openCreate}
                        className="flex items-center gap-2 rounded-md px-4 py-2.5 text-[0.82rem] font-bold transition-all hover:brightness-110"
                        style={{ background: C.green, color: C.void }}>
                        <IcoPlus /> التزام جديد
                    </button>
                </div>

                {/* ★ KPIs — التطبيع الرسمي من الخادم بالسنتات الصحيحة */}
                <div className="grid grid-cols-2 overflow-hidden rounded-lg border md:grid-cols-5"
                    style={{ background: C.card, borderColor: C.b }}>
                    {[
                        { l: 'التزامات شهرية', v: totals.monthly_expense_total ?? 0, dot: C.red, isMAD: true },
                        { l: 'دخل شهري متوقع', v: totals.monthly_income_total ?? 0, dot: C.cyan, isMAD: true },
                        { l: 'الصافي المتوقع', v: totals.monthly_net_expected ?? 0, dot: (totals.monthly_net_expected ?? 0) >= 0 ? C.green : C.red, isMAD: true },
                        { l: 'القادم خلال 7 أيام', v: totals.upcoming_7d_count ?? 0, dot: C.gold, isCount: true },
                        { l: 'تحتاج إجراءك', v: actionCount, dot: C.amber, isCount: true, badge: true },
                    ].map((x, i) => (
                        <div key={x.l} className="p-4" style={{ borderInlineStart: i ? `1px solid ${C.b}` : undefined }}>
                            <div className="flex items-center gap-1.5">
                                <span className="h-1.5 w-1.5 rounded-full" style={{ background: x.dot }} />
                                <span className={`${F.ar} text-[0.75rem]`} style={{ color: C.t4 }}>{x.l}</span>
                            </div>
                            <div className="mt-1.5 flex items-baseline gap-1.5">
                                <span className={`${F.mono} text-[1.2rem] font-bold ${x.badge && x.v > 0 ? 'animate-pulse' : ''}`}
                                    style={{ color: x.badge && x.v > 0 ? C.amber : C.t1 }}>
                                    {x.isCount ? x.v : fmtMAD(x.v)}
                                </span>
                                {x.isMAD && <span className={`${F.mono} text-[0.6rem]`} style={{ color: C.t4 }}>MAD</span>}
                            </div>
                        </div>
                    ))}
                </div>

                {/* ★ صندوق «تحتاج إجراءك» (§11.1/3) — عدّاده دائم في الصفحة لا في إشعار عابر */}
                {needsActionCount > 0 && (
                    <div className="rounded-lg border p-5" style={{ background: C.card, borderColor: `${C.amber}44` }}>
                        <div className="mb-4 flex items-center justify-between">
                            <h2 className={`${F.ar} text-[0.95rem] font-bold flex items-center gap-2`} style={{ color: C.amber }}>
                                <span className="h-2 w-2 rounded-full" style={{ background: C.amber }} />
                                تحتاج إجراءك
                                <span className={`${F.mono} text-[0.62rem] border px-2 py-0.5`}
                                    style={{ borderColor: `${C.amber}55`, color: C.amber, background: `${C.amber}0d` }}>
                                    {needsActionCount}
                                </span>
                            </h2>
                            <span className={`${F.mono} text-[0.55rem] tracking-[1px] border px-2 py-0.5`}
                                style={{ borderColor: C.b, color: C.t3, background: C.card2 }}>
                                ACTION REQUIRED
                            </span>
                        </div>
                        <div className="flex flex-col gap-2">
                            {occurrences.map((occ) => (
                                <OccurrenceCard key={occ.id} occ={occ} />
                            ))}
                        </div>
                        <div className={`${F.ar} text-[0.62rem] mt-3`} style={{ color: C.t4 }}>
                            «سجّل المعاملة» ينشئ معاملة بتاريخ الاستحقاق الأصلي ويغير الرصيد الآن. «تجاوز» لا يمس الرصيد إطلاقًا.
                        </div>
                    </div>
                )}

                {/* ★ مقترحات للتثبيت (§12) — إخفاء الجلسة فقط في v1 */}
                {visibleSuggestions.length > 0 && (
                    <div className="rounded-lg p-5" style={{ background: C.card }}>
                        <div className="mb-4 flex items-center justify-between">
                            <h2 className={`${F.ar} text-[0.95rem] font-bold`} style={{ color: C.t1 }}>مقترحات للتثبيت</h2>
                            <span className={`${F.mono} text-[0.55rem] tracking-[1px] border px-2 py-0.5`}
                                style={{ borderColor: C.b, color: C.t3, background: C.card2 }}>
                                DETECTED
                            </span>
                        </div>
                        <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                            {visibleSuggestions.map((s) => (
                                <div key={s.name} className="flex items-center justify-between gap-3 border p-3"
                                    style={{ borderColor: C.b, background: C.card2 }}>
                                    <div className="min-w-0">
                                        <div className={`${F.ar} text-[0.82rem] font-bold truncate`} style={{ color: C.t1 }}>{s.name}</div>
                                        <div className={`${F.mono} text-[0.6rem] mt-0.5`} style={{ color: C.t3 }}>
                                            {fmtMAD(s.amount)} MAD / {FREQUENCY_LABELS[s.frequency] ?? 'شهري'} · {s.reason}
                                        </div>
                                    </div>
                                    <div className="flex items-center gap-1.5 shrink-0">
                                        <button type="button" onClick={() => openFromSuggestion(s)}
                                            className="border px-3 py-1.5 text-[0.7rem] font-bold transition-all hover:brightness-110"
                                            style={{ borderColor: `${C.green}88`, color: C.green, background: `${C.green}0d` }}>
                                            ثبّته
                                        </button>
                                        <button type="button" onClick={() => dismissSuggestion(s)} title="إخفاء هذه الجلسة"
                                            className="flex h-7 w-7 items-center justify-center border transition-colors"
                                            style={{ borderColor: C.b, color: C.t3 }}
                                            onMouseEnter={e => { e.currentTarget.style.color = C.red; e.currentTarget.style.borderColor = `${C.red}66`; }}
                                            onMouseLeave={e => { e.currentTarget.style.color = C.t3; e.currentTarget.style.borderColor = C.b; }}>
                                            <IcoSkip />
                                        </button>
                                    </div>
                                </div>
                            ))}
                        </div>
                        <div className={`${F.ar} text-[0.62rem] mt-3`} style={{ color: C.t4 }}>
                            اكتشفناها من معاملاتك المتكررة — التثبيت يفتح نافذة معبأة ولا ينشئ شيئًا قبل تأكيدك كل الحقول.
                        </div>
                    </div>
                )}

                {/* ★ تبويبات القواعد: نشطة | موقوفة/منتهية */}
                <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center overflow-hidden rounded-md border" style={{ borderColor: C.b }}>
                        {[
                            ['active', `نشطة (${activeRules.length})`],
                            ['inactive', `موقوفة/منتهية (${inactiveRules.length})`],
                        ].map(([key, label]) => (
                            <button key={key} type="button" onClick={() => setTab(key)}
                                className="px-4 py-2 text-[0.78rem] font-semibold transition-colors"
                                style={tab === key
                                    ? { color: C.t1, background: C.card2 }
                                    : { color: C.t3, background: 'transparent' }}>
                                {label}
                            </button>
                        ))}
                    </div>
                    <div className={`${F.mono} text-[0.58rem]`} style={{ color: C.t4 }}>
                        السنوي: {fmtMAD(totals.yearly_expense_total ?? 0)} MAD التزامات
                    </div>
                </div>

                {/* CARDS / EMPTY */}
                {shownRules.length === 0 ? (
                    <div className="border-2 border-dashed p-14 text-center" style={{ borderColor: `${C.b}80` }}>
                        <div className={`${F.mono} text-[0.75rem] tracking-[2px]`} style={{ color: C.t4 }}>
                            {tab === 'active'
                                ? '// لا توجد التزامات مثبتة — كراء المنزل أول مثال //'
                                : '// لا توجد التزامات موقوفة أو منتهية //'}
                        </div>
                        {tab === 'active' && (
                            <div className={`${F.ar} mt-2 text-[0.75rem]`} style={{ color: C.t4 }}>
                                ابدأ بتثبيت بند يتكرر كل شهر — يسجَّل وحده أو بقرارك عند الاستحقاق
                            </div>
                        )}
                        {tab === 'active' && (
                            <button type="button" onClick={openCreate}
                                className="mt-4 inline-flex items-center gap-2 rounded-md px-5 py-2.5 text-[0.82rem] font-bold transition-all hover:brightness-110"
                                style={{ background: C.green, color: C.void }}>
                                <IcoPlus /> أنشئ أول التزام
                            </button>
                        )}
                    </div>
                ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                        {shownRules.map((r) => (
                            <RuleCard key={r.uuid} r={r} today={today} onEdit={openEdit} onDelete={setDeleting}
                                onToggle={toggleRule} busy={busyToggle === r.uuid} />
                        ))}
                    </div>
                )}

                {/* تذكير التشغيل (D7) */}
                <div className={`${F.ar} text-[0.62rem] border p-3`} style={{ borderColor: C.b, color: C.t4, background: C.card }}>
                    المعالجة اليومية تعمل عبر الجدولة (07:00 بتوقيت المغرب على جهازك عبر schedule:work).
                    الاستحقاقات الأقدم من أسبوعين تظهر هنا في «تحتاج إجراءك» ولا تُسجَّل تلقائيًا إلا بقرارك.
                </div>

                <RecurringModal open={modalOpen} onClose={() => setModalOpen(false)} rule={editing} prefill={prefill}
                    accounts={accounts} categories={categories} />
                <ConfirmModal rule={deleting} onClose={() => setDeleting(null)} />
            </div>
        </AuthenticatedLayout>
    );
}
