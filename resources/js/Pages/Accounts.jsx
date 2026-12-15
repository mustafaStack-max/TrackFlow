import { useEffect, useMemo, useState } from 'react';
import { Head, useForm } from '@inertiajs/react';
import AuthenticatedLayout from '@/Layouts/AuthenticatedLayout';
import { COLORS as C, FONT as F } from '@/shared/lib/theme';
import { fmtMAD } from '@/shared/lib/format';
import { PageHeader, Btn, PlusIcon, IconButton, IcoEdit, IcoDel, StatsBar, ModalShell, ModalSubmit, ConfirmDeleteModal } from '@/shared/ui';


const ACC_ICONS = {
    cash: (p) => (
        <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" {...p}>
            <rect x="2" y="5" width="16" height="11" rx="1.5" />
            <circle cx="10" cy="10.5" r="2.5" />
            <path d="M2 8.5h3M15 8.5h3" strokeLinecap="round" />
        </svg>
    ),
    bank: (p) => (
        <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" {...p}>
            <path d="M10 2L2 7h16L10 2z" strokeLinejoin="round" />
            <path d="M3 8v8M7 8v8M11 8v8M15 8v8M17 8v8M2 16h16" strokeLinecap="round" />
        </svg>
    ),
    card: (p) => (
        <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" {...p}>
            <rect x="1" y="4" width="18" height="13" rx="1.5" />
            <path d="M1 8h18" strokeWidth="2" />
            <circle cx="5" cy="12" r="1" fill="currentColor" stroke="none" />
            <circle cx="8" cy="12" r="1" fill="currentColor" stroke="none" />
        </svg>
    ),
    savings: (p) => (
        <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" {...p}>
            <rect x="3" y="5" width="14" height="11" rx="1" />
            <path d="M6 5V3.5a.5.5 0 0 1 .5-.5h7a.5.5 0 0 1 .5.5V5" />
            <path d="M10 8v5M7.5 10.5h5" strokeLinecap="round" />
        </svg>
    ),
    other: (p) => (
        <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" {...p}>
            <rect x="3" y="3" width="14" height="14" rx="1" />
            <circle cx="7" cy="7" r="1" fill="currentColor" stroke="none" />
            <circle cx="13" cy="7" r="1" fill="currentColor" stroke="none" />
            <circle cx="7" cy="13" r="1" fill="currentColor" stroke="none" />
            <circle cx="13" cy="13" r="1" fill="currentColor" stroke="none" />
            <circle cx="10" cy="10" r="1" fill="currentColor" stroke="none" />
        </svg>
    ),
};

const ACC_TYPES = [
    { value: 'cash', label: 'CASH', labelAr: 'نقدي' },
    { value: 'bank', label: 'BANK', labelAr: 'بنكي' },
    { value: 'card', label: 'CARD', labelAr: 'بطاقة' },
    { value: 'savings', label: 'SAVE', labelAr: 'ادخار' },
    { value: 'other', label: 'OTHER', labelAr: 'آخر' },
];

const FILTERS = {
    all: { label: 'الكل' },
    cash: { label: 'نقدي' },
    bank: { label: 'بنكي' },
    card: { label: 'بطاقة' },
    savings: { label: 'ادخار' },
    other: { label: 'آخر' },
};

const PALETTE = [
    '#00e676', '#00d4ff', '#ffab00', '#ff3d5a', '#b388ff',
    '#40c4ff', '#ff6d00', '#69f0ae', '#ffd740', '#ea80fc',
    '#00bfa5', '#64ffda', '#ff9100', '#d500f9', '#7c4dff',
];

/* أيقونات واجهة المستخدم */
const IcoSearch = (p) => (<svg width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" {...p}><circle cx="9" cy="9" r="6"/><path d="M13.5 13.5L18 18" strokeLinecap="round"/></svg>);
const IcoClose = (p) => (<svg width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" {...p}><path d="M5 5l10 10M15 5L5 15" strokeLinecap="round"/></svg>);

/* ★ fmtMAD من المكتبة المشتركة (PR #1) — نفس تنسيق ar-MA لكن مصدر واحد */
const fmt = fmtMAD;

export default function Accounts({ accounts = [] }) {
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [editingAccount, setEditingAccount] = useState(null);
    const [confirmDelete, setConfirmDelete] = useState(null);
    const [search, setSearch] = useState('');
    const [filter, setFilter] = useState('all');

    /* ── إحصائيات ── */
    const stats = useMemo(() => {
        const total = accounts.length;
        const totalBalance = accounts.reduce((s, a) => s + parseFloat(a.balance || 0), 0);
        const totalIncome = accounts.reduce((s, a) => s + parseFloat(a.total_income || 0), 0);
        const totalExpense = accounts.reduce((s, a) => s + parseFloat(a.total_expense || 0), 0);
        const net = totalIncome - totalExpense;
        const byType = {};
        ACC_TYPES.forEach(t => { byType[t.value] = accounts.filter(a => a.type === t.value).length; });
        const richest = [...accounts].sort((a, b) => parseFloat(b.balance || 0) - parseFloat(a.balance || 0))[0];
        const avgBalance = total > 0 ? totalBalance / total : 0;
        return { total, totalBalance, totalIncome, totalExpense, net, byType, richest, avgBalance };
    }, [accounts]);

    /* ── فلترة + بحث ── */
    const filtered = useMemo(() => {
        return accounts.filter(a => {
            if (filter !== 'all' && a.type !== filter) return false;
            if (search && !a.name.toLowerCase().includes(search.toLowerCase()) &&
                !(a.type || '').toLowerCase().includes(search.toLowerCase())) return false;
            return true;
        });
    }, [accounts, filter, search]);

    /* ── نموذج الإدخال ── */
    const { data, setData, post, put, delete: destroy, processing, errors, reset, clearErrors } = useForm({
        name: '',
        type: 'cash',
        balance: '0.00',
        color_hex: '#00e676',
    });


    const openCreate = () => {
        setEditingAccount(null);
        reset();
        setData({ name: '', type: 'cash', balance: '0.00', color_hex: '#00e676' });
        clearErrors();
        setIsModalOpen(true);
    };

    const openEdit = (account) => {
        setEditingAccount(account);
        setData({
            name: account.name,
            type: account.type,
            balance: account.balance,
            color_hex: account.color_hex || '#00e676',
        });
        clearErrors();
        setIsModalOpen(true);
    };

    const handleSubmit = (e) => {
        e.preventDefault();
        if (editingAccount) {
            put(route('accounts.update', editingAccount.uuid), {
                onSuccess: () => setIsModalOpen(false),
            });
        } else {
            post(route('accounts.store'), {
                onSuccess: () => {
                    setIsModalOpen(false);
                    reset();
                },
            });
        }
    };

    const confirmDeleteAction = () => {
        if (confirmDelete) {
            destroy(route('accounts.destroy', confirmDelete.id), {
                onSuccess: () => setConfirmDelete(null),
            });
        }
    };

    const PreviewIcon = ACC_ICONS[data.type] || ACC_ICONS.other;

    return (
        <AuthenticatedLayout>
            <Head title="إدارة الحسابات" />
            <div dir="rtl" className="flex flex-col gap-6">

                {/* ★ HEADER — نمط موحّد */}
                <PageHeader
                    title="إدارة الحسابات"
                    subtitle="نقدي، بنكي، بطاقة، ادخار — كل أرصدتك أمامك بلونها ونوعها"
                    actions={
                        <Btn onClick={openCreate} icon={<PlusIcon />}>حساب جديد</Btn>
                    }
                />

                {/* STATS — شبكة النقاط الموحّدة */}
                <StatsBar cols={4} items={[
                    { label: 'الثروة الإجمالية', v: fmt(stats.totalBalance), dot: C.gold, kind: 'raw' },
                    { label: 'إجمالي الدخل', v: `+${fmt(stats.totalIncome)}`, dot: C.green, kind: 'raw' },
                    { label: 'إجمالي المصاريف', v: `-${fmt(stats.totalExpense)}`, dot: C.red, kind: 'raw' },
                    { label: 'الحسابات', v: stats.total, dot: C.cyan, kind: 'count' },
                ]} />

                {/* TOOLBAR: بحث + فلترة */}
                <div className="flex flex-wrap items-center gap-3 border p-3" style={{ background: C.card, borderColor: C.b }}>
                    <div className="flex flex-1 items-center gap-2 border px-3 py-2 min-w-[220px]" style={{ borderColor: C.b, background: C.card2 }}>
                        <span style={{ color: C.t4 }}><IcoSearch /></span>
                        <input type="text" value={search} onChange={(e) => setSearch(e.target.value)}
                            placeholder="ابحث في الحسابات..."
                            className={`${F.ar} flex-1 bg-transparent text-[0.78rem] outline-none`}
                            style={{ color: C.t1 }} />
                        {search && (
                            <button type="button" onClick={() => setSearch('')} style={{ color: C.t4 }}>
                                <IcoClose />
                            </button>
                        )}
                    </div>
                    <div className="flex flex-wrap items-center gap-1">
                        {Object.entries(FILTERS).map(([key, def]) => {
                            const count = key === 'all' ? stats.total : (stats.byType[key] || 0);
                            return (
                                <button key={key} type="button" onClick={() => setFilter(key)}
                                    className={`${F.ar} flex items-center gap-1.5 border px-3 py-2 text-[0.75rem] font-semibold transition-colors`}
                                    style={filter === key
                                        ? { borderColor: C.green, color: C.void, background: C.green }
                                        : { borderColor: C.b, color: C.t3 }}>
                                    {def.label}
                                    <span className={`${F.mono} text-[0.55rem] opacity-70`}>({count})</span>
                                </button>
                            );
                        })}
                    </div>
                    <div className={`${F.mono} text-[0.6rem] tracking-[1.5px]`} style={{ color: C.t4 }}>
                        {filtered.length} / {accounts.length}
                    </div>
                </div>

                {/* GRID */}
                {filtered.length === 0 ? (
                    <div className="border-2 border-dashed p-14 text-center" style={{ borderColor: `${C.b}80` }}>
                        <div className={`${F.mono} text-[0.75rem] tracking-[2px]`} style={{ color: C.t4 }}>
                            {search ? '// لا توجد نتائج مطابقة //' : '// لا توجد حسابات بعد — أضف محفظتك الأولى //'}
                        </div>
                        {!search && (
                            <Btn onClick={openCreate} className="mt-4" icon={<PlusIcon />}>أضف أول حساب</Btn>
                        )}
                    </div>
                ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                        {filtered.map((account) => {
                            const rb = parseFloat(account.balance || 0);
                            const inc = parseFloat(account.total_income || 0);
                            const exp = parseFloat(account.total_expense || 0);
                            const txCount = account.tx_count || 0;
                            const color = account.color_hex || C.green;
                            const TypeIcon = ACC_ICONS[account.type] || ACC_ICONS.other;
                            const typeInfo = ACC_TYPES.find(t => t.value === account.type) || ACC_TYPES[4];

                            return (
                                <div key={account.uuid || account.id}
                                    className="relative overflow-hidden border p-4 transition-all duration-200 hover:-translate-y-px"
                                    style={{ background: C.card, borderColor: C.b }}>
                                    <div className="absolute top-0 left-0 right-0 h-[2px]" style={{ background: color }} />

                                    <div className="flex items-start justify-between gap-2 mt-1 mb-3">
                                        <div className="flex items-center gap-2.5 min-w-0">
                                            <div className="flex h-10 w-10 items-center justify-center border shrink-0"
                                                style={{ borderColor: `${color}55`, background: `${color}15`, color }}>
                                                <TypeIcon />
                                            </div>
                                            <div className="min-w-0">
                                                <div className={`${F.head} text-[0.95rem] font-bold truncate`} style={{ color: C.t1 }}>
                                                    {account.name}
                                                </div>
                                                <span className={`${F.mono} text-[0.55rem] tracking-[2px] border px-1.5 py-0.5 inline-block mt-0.5`}
                                                    style={{ color, borderColor: `${color}55`, background: `${color}15` }}>
                                                    {typeInfo.label}
                                                </span>
                                            </div>
                                        </div>
                                        <div className="flex gap-1.5 shrink-0">
                                            <IconButton hover="gold" title="تعديل" onClick={() => openEdit(account)}>
                                                <IcoEdit />
                                            </IconButton>
                                            <IconButton hover="red" title="حذف" onClick={() => setConfirmDelete(account)}>
                                                <IcoDel />
                                            </IconButton>
                                        </div>
                                    </div>

                                    <div className="flex items-baseline gap-2 mb-3">
                                        <span className={`${F.mono} text-[1.8rem] font-bold tracking-tight`} style={{ color, textShadow: `0 0 20px ${color}33` }}>
                                            {fmt(rb)}
                                        </span>
                                        <span className={`${F.mono} text-[0.65rem]`} style={{ color: C.t4 }}>MAD</span>
                                    </div>

                                    <div className="grid grid-cols-2 gap-2 mb-3">
                                        <div className="border p-2" style={{ borderColor: C.b, background: C.card2 }}>
                                            <div className={`${F.mono} text-[0.55rem] tracking-[1px] uppercase mb-0.5`} style={{ color: C.t4 }}>↑ INCOME</div>
                                            <div className={`${F.mono} text-[0.85rem] font-bold`} style={{ color: C.green }}>
                                                +{fmt(inc)}
                                            </div>
                                        </div>
                                        <div className="border p-2" style={{ borderColor: C.b, background: C.card2 }}>
                                            <div className={`${F.mono} text-[0.55rem] tracking-[1px] uppercase mb-0.5`} style={{ color: C.t4 }}>↓ EXPENSE</div>
                                            <div className={`${F.mono} text-[0.85rem] font-bold`} style={{ color: C.red }}>
                                                -{fmt(exp)}
                                            </div>
                                        </div>
                                    </div>

                                    <div className="flex items-center justify-between border-t pt-2" style={{ borderColor: C.b }}>
                                        <span className={`${F.mono} text-[0.6rem] tracking-[1px]`} style={{ color: C.t4 }}>
                                            {txCount} عملية
                                        </span>
                                        <span className={`${F.mono} text-[0.6rem] tracking-[1px]`} style={{ color: C.t4 }}>
                                            {typeInfo.labelAr}
                                        </span>
                                    </div>
                                </div>
                            );
                        })}

                        {/* بطاقة إضافة جديدة */}
                        <button type="button" onClick={openCreate}
                            className="flex min-h-[220px] flex-col items-center justify-center gap-2.5 border-2 border-dashed transition-colors hover:bg-white/[0.03]"
                            style={{ borderColor: `${C.green}55` }}>
                            <span style={{ color: C.green, opacity: 0.6 }}><PlusIcon width="24" height="24" /></span>
                            <span className={`${F.ar} text-[0.85rem] font-bold`} style={{ color: C.green }}>
                                حساب جديد
                            </span>
                            <span className={`${F.mono} text-[0.55rem] tracking-[1px]`} style={{ color: C.t4 }}>
                                CASH · BANK · CARD · SAVINGS
                            </span>
                        </button>
                    </div>
                )}

                {/* MODAL (إنشاء / تعديل) — هيكل موحّد */}
                {isModalOpen && (
                    <ModalShell open onClose={() => setIsModalOpen(false)}
                        title={editingAccount ? `تعديل: ${editingAccount.name}` : 'حساب جديد'} maxWidth="500px">
                            <form onSubmit={handleSubmit} className="flex flex-col gap-4 p-5">
                                {/* معاينة حية */}
                                <div className="flex items-center gap-3 border p-3" style={{ borderColor: C.b, background: C.card2 }}>
                                    <div className="flex h-12 w-12 shrink-0 items-center justify-center border"
                                        style={{ borderColor: `${data.color_hex}66`, background: `${data.color_hex}15`, color: data.color_hex }}>
                                        <PreviewIcon />
                                    </div>
                                    <div className="min-w-0 flex-1">
                                        <div className={`${F.head} text-[0.95rem] font-bold truncate`} style={{ color: C.t1 }}>
                                            {data.name || 'اسم الحساب'}
                                        </div>
                                        <div className={`${F.mono} text-[0.6rem] tracking-[2px] uppercase truncate mt-0.5`} style={{ color: data.color_hex }}>
                                            {data.type}
                                        </div>
                                    </div>
                                    <div className={`${F.mono} text-[1.1rem] font-bold`} style={{ color: data.color_hex }}>
                                        {fmt(data.balance || 0)}
                                    </div>
                                </div>

                                {/* الاسم */}
                                <div className="flex flex-col gap-1.5">
                                    <label className={`${F.mono} text-[0.6rem] tracking-[2px] uppercase`} style={{ color: C.t4 }}>
                                        // اسم الحساب
                                    </label>
                                    <input type="text" value={data.name} onChange={(e) => setData('name', e.target.value)}
                                        placeholder="مثال: CIH Bank, Cash Wallet..." required
                                        className={`${F.ar} border px-3 py-2.5 text-[0.82rem] outline-none transition-colors focus:brightness-125`}
                                        style={{ background: C.card2, borderColor: errors.name ? C.red : C.b, color: C.t1 }} />
                                    {errors.name && <div className={`${F.mono} text-[0.65rem]`} style={{ color: C.red }}>{errors.name}</div>}
                                </div>

                                {/* نوع الحساب */}
                                <div className="flex flex-col gap-1.5">
                                    <label className={`${F.mono} text-[0.6rem] tracking-[2px] uppercase`} style={{ color: C.t4 }}>
                                        // نوع الحساب
                                    </label>
                                    <div className="grid grid-cols-5 gap-1.5">
                                        {ACC_TYPES.map((t) => {
                                            const Icon = ACC_ICONS[t.value];
                                            const active = data.type === t.value;
                                            return (
                                                <button type="button" key={t.value} onClick={() => setData('type', t.value)}
                                                    className="border px-1 py-2.5 text-center transition-all"
                                                    style={{
                                                        borderColor: active ? data.color_hex : C.b,
                                                        background: active ? `${data.color_hex}15` : C.card2,
                                                        color: active ? data.color_hex : C.t3,
                                                    }}>
                                                    <div className="flex justify-center mb-1">
                                                        <Icon />
                                                    </div>
                                                    <div className={`${F.mono} text-[0.55rem] tracking-[1px]`}>
                                                        {t.label}
                                                    </div>
                                                </button>
                                            );
                                        })}
                                    </div>
                                </div>

                                {/* الرصيد */}
                                <div className="flex flex-col gap-1.5">
                                    <label className={`${F.mono} text-[0.6rem] tracking-[2px] uppercase`} style={{ color: C.t4 }}>
                                        // الرصيد الابتدائي (MAD)
                                    </label>
                                    <input type="number" min="0" step="0.01" placeholder="0.00"
                                        value={data.balance} onChange={(e) => setData('balance', e.target.value)}
                                        className={`${F.mono} border px-3 py-2.5 text-[1.05rem] outline-none transition-colors focus:brightness-125`}
                                        style={{ background: C.card2, borderColor: C.b, color: data.color_hex }} />
                                </div>

                                {/* اللون */}
                                <div className="flex flex-col gap-1.5">
                                    <label className={`${F.mono} text-[0.6rem] tracking-[2px] uppercase`} style={{ color: C.t4 }}>
                                        // اللون
                                    </label>
                                    <div className="flex flex-wrap gap-2 border p-3" style={{ borderColor: C.b, background: C.card2 }}>
                                        {PALETTE.map(c => (
                                            <button type="button" key={c} title={c} onClick={() => setData('color_hex', c)}
                                                className="h-8 w-8 border-2 transition-all hover:scale-110"
                                                style={{
                                                    background: c,
                                                    borderColor: data.color_hex === c ? C.t1 : 'transparent',
                                                    transform: data.color_hex === c ? 'scale(1.1)' : undefined,
                                                }} />
                                        ))}
                                    </div>
                                    <input type="text" value={data.color_hex} onChange={(e) => setData('color_hex', e.target.value)}
                                        className={`${F.mono} mt-1 border px-3 py-1.5 text-[0.7rem] uppercase outline-none`}
                                        style={{ background: C.card2, borderColor: C.b, color: data.color_hex }} />
                                </div>

                                <ModalSubmit processing={processing}>
                                    {editingAccount ? '// تحديث //' : '// حفظ //'}
                                </ModalSubmit>
                            </form>
                    </ModalShell>
                )}

                {/* تأكيد الحذف — مودال موحّد */}
                <ConfirmDeleteModal
                    open={!!confirmDelete}
                    onClose={() => setConfirmDelete(null)}
                    onConfirm={confirmDeleteAction}
                    subject={confirmDelete?.name}
                    subjectColor={confirmDelete?.color_hex}
                    message="هل تريد حذف الحساب:"
                    warning="هذا الإجراء لا يمكن التراجع عنه. جميع المعاملات المرتبطة بهذا الحساب ستبقى لكنها لن تُحتسب في الإجماليات."
                />
            </div>
        </AuthenticatedLayout>
    );
}

