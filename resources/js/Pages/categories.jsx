import { useEffect, useMemo, useState } from 'react';
import { Head, useForm } from '@inertiajs/react';
import AuthenticatedLayout from '@/Layouts/AuthenticatedLayout';
import { COLORS as C, FONT as F } from '@/shared/lib/theme';
import { PageHeader, Btn, PlusIcon, IconButton, IcoEdit, IcoDel, IcoClose, StatsBar, ModalShell, ModalSubmit, ConfirmDeleteModal } from '@/shared/ui';


/* ── مكتبة أيقونات SVG للتصنيفات ── */
const CAT_ICONS = {
    food:      (p) => (<svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" {...p}><path d="M5 3v14M5 10h2M13 3c1.5 0 3 1.5 3 3.5V10c0 1-.8 1.8-1.8 1.8H13V17" strokeLinecap="round" strokeLinejoin="round"/></svg>),
    shopping:  (p) => (<svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" {...p}><path d="M5 6h10l1 11H4L5 6z" strokeLinejoin="round"/><path d="M7 6a3 3 0 0 1 6 0" strokeLinecap="round"/></svg>),
    transport: (p) => (<svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" {...p}><rect x="3" y="6" width="14" height="8" rx="1.5"/><circle cx="7" cy="14" r="1.5"/><circle cx="13" cy="14" r="1.5"/><path d="M3 10h14" strokeLinecap="round"/></svg>),
    health:    (p) => (<svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" {...p}><path d="M10 17s-6-4.5-6-8.5a3.5 3.5 0 0 1 6-2.5 3.5 3.5 0 0 1 6 2.5c0 4-6 8.5-6 8.5z" strokeLinejoin="round"/></svg>),
    home:      (p) => (<svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" {...p}><path d="M3 10l7-7 7 7v7a1 1 0 0 1-1 1h-4v-5H8v5H4a1 1 0 0 1-1-1v-7z" strokeLinejoin="round"/></svg>),
    bills:     (p) => (<svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" {...p}><rect x="3" y="4" width="14" height="12" rx="1"/><path d="M7 8h6M7 11h4" strokeLinecap="round"/></svg>),
    fun:       (p) => (<svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" {...p}><circle cx="10" cy="10" r="7"/><path d="M7 8h1M12 8h1M7 12s1.5 2 3 2 3-2 3-2" strokeLinecap="round"/></svg>),
    education: (p) => (<svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" {...p}><path d="M2 8l8-4 8 4-8 4-8-4z" strokeLinejoin="round"/><path d="M5 9.5v4.5c0 1 2.2 2 5 2s5-1 5-2V9.5" strokeLinecap="round"/></svg>),
    salary:    (p) => (<svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" {...p}><rect x="2" y="5" width="16" height="11" rx="1.5"/><path d="M2 9h16" strokeLinecap="round"/><circle cx="14" cy="12.5" r="1" fill="currentColor" stroke="none"/></svg>),
    savings:   (p) => (<svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" {...p}><path d="M3 11c0-3 2-6 7-6s7 3 7 6v1H3v-1z" strokeLinejoin="round"/><circle cx="6" cy="9" r="0.7" fill="currentColor" stroke="none"/><path d="M5 14v2M15 14v2" strokeLinecap="round"/></svg>),
    travel:    (p) => (<svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" {...p}><path d="M10 2l1.5 6h6L12 11l1.5 6L10 13.5 6.5 17 8 11 2.5 8h6z" strokeLinejoin="round"/></svg>),
    gift:      (p) => (<svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" {...p}><rect x="3" y="8" width="14" height="9" rx="1"/><path d="M10 8v9M3 11.5h14M7 8a2 2 0 1 1 3-3M13 8a2 2 0 1 0-3-3" strokeLinecap="round"/></svg>),
    invest:    (p) => (<svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" {...p}><path d="M3 16V6M7 16V9M11 16V4M15 16v-7" strokeLinecap="round"/><path d="M3 6l4 3 4-5 4 3" strokeLinecap="round" strokeLinejoin="round"/></svg>),
    default:   (p) => (<svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" {...p}><circle cx="10" cy="10" r="7"/><path d="M10 6v4l3 2" strokeLinecap="round"/></svg>),
};
const ICON_KEYS = Object.keys(CAT_ICONS).filter(k => k !== 'default');

/* أيقونات واجهة المستخدم */
const IcoSearch = (p) => (<svg width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" {...p}><circle cx="9" cy="9" r="6"/><path d="M13.5 13.5L18 18" strokeLinecap="round"/></svg>);
const IcoTrend = (p) => (<svg width="10" height="10" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" {...p}><path d="M3 15l5-5 3 3 6-7M13 6h4v4" strokeLinecap="round" strokeLinejoin="round"/></svg>);
const IcoShield = (p) => (<svg width="11" height="11" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" {...p}><path d="M10 2l7 3v5c0 4-3 7-7 8-4-1-7-4-7-8V5l7-3z" strokeLinejoin="round"/></svg>);
const IcoPalette = (p) => (<svg width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" {...p}><path d="M10 2a8 8 0 1 0 0 16c1.5 0 2-1 2-2s-1-1.5-1-2.5 1-1.5 2.5-1.5H15a3 3 0 0 0 3-3 8 8 0 0 0-8-7z" strokeLinejoin="round"/><circle cx="7" cy="8" r="1" fill="currentColor" stroke="none"/><circle cx="12" cy="7" r="1" fill="currentColor" stroke="none"/><circle cx="14" cy="10" r="1" fill="currentColor" stroke="none"/></svg>);

const PALETTE = [
    '#00e676', '#00d4ff', '#ffab00', '#ff3d5a', '#b388ff',
    '#40c4ff', '#ff6d00', '#69f0ae', '#ffd740', '#ea80fc',
    '#00bfa5', '#64ffda', '#ff9100', '#d500f9', '#7c4dff',
];

const FILTERS = {
    all:    { label: 'الكل', icon: null },
    system: { label: 'النظام', icon: <IcoShield width="10" height="10" /> },
    custom: { label: 'مخصص', icon: <IcoPalette /> },
};

export default function Categories({ Categories = [] }) {
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [modalMode, setModalMode] = useState('create');
    const [currentCategoryId, setCurrentCategoryId] = useState(null);
    const [confirmDelete, setConfirmDelete] = useState(null);
    const [search, setSearch] = useState('');
    const [filter, setFilter] = useState('all');

    /* ── إحصائيات ── */
    const stats = useMemo(() => {
        const total = Categories.length;
        const system = Categories.filter(c => c.is_system).length;
        const custom = total - system;
        const totalUsage = Categories.reduce((s, c) => s + (c.usage_count || 0), 0);
        const sorted = [...Categories].sort((a, b) => (b.usage_count || 0) - (a.usage_count || 0));
        const top = sorted[0];
        return { total, system, custom, totalUsage, top };
    }, [Categories]);

    /* ── فلترة + بحث ── */
    const filtered = useMemo(() => {
        return Categories.filter(c => {
            if (filter === 'system' && !c.is_system) return false;
            if (filter === 'custom' && c.is_system) return false;
            if (search && !c.name.toLowerCase().includes(search.toLowerCase()) &&
                !(c.icon || '').toLowerCase().includes(search.toLowerCase())) return false;
            return true;
        });
    }, [Categories, filter, search]);

    const topId = stats.top?.id;

    /* ── نموذج الإدخال ── */
    const { data, setData, post, put, delete: destroy, processing, errors, reset, clearErrors } = useForm({
        name: '',
        icon: 'default',
        color_hex: '#00e676',
    });


    const openCreate = () => {
        setModalMode('create');
        reset();
        setData({ name: '', icon: 'default', color_hex: '#00e676' });
        clearErrors();
        setIsModalOpen(true);
    };

    const openEdit = (c) => {
        setModalMode('edit');
        setCurrentCategoryId(c.id);
        setData({ name: c.name, icon: c.icon || 'default', color_hex: c.color_hex || '#00e676' });
        clearErrors();
        setIsModalOpen(true);
    };

    const handleSubmit = (e) => {
        e.preventDefault();
        if (modalMode === 'create') {
            post(route('categories.store'), { onSuccess: () => setIsModalOpen(false) });
        } else {
            put(route('categories.update', currentCategoryId), { onSuccess: () => setIsModalOpen(false) });
        }
    };

    const confirmDeleteAction = () => {
        if (confirmDelete) {
            destroy(route('categories.destroy', confirmDelete.id), {
                onSuccess: () => setConfirmDelete(null),
            });
        }
    };

    const PreviewIcon = CAT_ICONS[data.icon] || CAT_ICONS.default;

    return (
        <AuthenticatedLayout>
            <Head title="إدارة التصنيفات" />
            <div dir="rtl" className="flex flex-col gap-6">

                {/* ══ HEADER — نمط موحّد ══ */}
                <PageHeader
                    title="إدارة التصنيفات"
                    subtitle="نظّم معاملاتك في فئات — أضف خاصة بك أو استعمل فئات النظام"
                    actions={
                        <Btn onClick={openCreate} icon={<PlusIcon />}>تصنيف جديد</Btn>
                    }
                />

                {/* ══ STATS — شبكة النقاط الموحّدة ══ */}
                <StatsBar cols={4} items={[
                    { label: 'إجمالي التصنيفات', v: stats.total, dot: C.cyan, kind: 'count' },
                    { label: 'تصنيفات النظام', v: stats.system, dot: C.green, kind: 'count' },
                    { label: 'تصنيفات مخصصة', v: stats.custom, dot: C.gold, kind: 'count' },
                    { label: 'إجمالي الاستخدام', v: stats.totalUsage, dot: C.red, kind: 'count' },
                ]} />

                {/* ══ TOOLBAR ══ */}
                <div className="flex flex-wrap items-center gap-3 border p-3" style={{ background: C.card, borderColor: C.b }}>
                    <div className="flex flex-1 items-center gap-2 border px-3 py-2 min-w-[220px]" style={{ borderColor: C.b, background: C.card2 }}>
                        <span style={{ color: C.t4 }}><IcoSearch /></span>
                        <input type="text" value={search} onChange={(e) => setSearch(e.target.value)}
                            placeholder="ابحث في التصنيفات..."
                            className={`${F.ar} flex-1 bg-transparent text-[0.78rem] outline-none`}
                            style={{ color: C.t1 }} />
                        {search && (
                            <button type="button" onClick={() => setSearch('')} style={{ color: C.t4 }}>
                                <IcoClose />
                            </button>
                        )}
                    </div>
                    <div className="flex items-center gap-1">
                        {Object.entries(FILTERS).map(([key, def]) => (
                            <button key={key} type="button" onClick={() => setFilter(key)}
                                className={`${F.ar} flex items-center gap-1.5 border px-3 py-2 text-[0.75rem] font-semibold transition-colors`}
                                style={filter === key
                                    ? { borderColor: C.green, color: C.void, background: C.green }
                                    : { borderColor: C.b, color: C.t3 }}>
                                {def.icon}
                                {def.label}
                            </button>
                        ))}
                    </div>
                    <div className={`${F.mono} text-[0.6rem] tracking-[1.5px]`} style={{ color: C.t4 }}>
                        {filtered.length} / {Categories.length}
                    </div>
                </div>

                {/* ══ GRID ══ */}
                {filtered.length === 0 ? (
                    <div className="border p-12 text-center" style={{ background: C.card, borderColor: C.b }}>
                        <div className={`${F.mono} text-[0.75rem] tracking-[2px]`} style={{ color: C.t4 }}>
                            {search ? '// لا توجد نتائج مطابقة //' : '// لا توجد تصنيفات في هذا القسم //'}
                        </div>
                    </div>
                ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
                        {filtered.map((category) => {
                            const color = category.color_hex || C.green;
                            const isSystem = !!category.is_system;
                            const Icon = CAT_ICONS[category.icon] || CAT_ICONS.default;
                            const usage = category.usage_count || 0;
                            const isTop = category.id === topId && usage > 0;
                            const pct = stats.top && stats.top.usage_count > 0
                                ? (usage / stats.top.usage_count) * 100 : 0;

                            return (
                                <div key={category.id}
                                    className="relative p-4 transition-all duration-200 hover:-translate-y-px group"
                                    style={{ background: C.card2, border: `1px solid ${C.b}` }}
                                    onMouseEnter={e => e.currentTarget.style.borderColor = C.bHot}
                                    onMouseLeave={e => e.currentTarget.style.borderColor = C.b}>

                                    {/* ══ HEADER ══ */}
                                    <div className="flex items-start gap-3">
                                        {/* ★ الأيقونة: اللون هنا فقط (tint 10%) */}
                                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md"
                                            style={{ background: `${color}14`, color }}>
                                            <Icon />
                                        </span>

                                        {/* الاسم + شارة SYSTEM (درع صغير فقط) */}
                                        <div className="min-w-0 flex-1">
                                            <div className="flex items-center gap-1.5">
                                                <span className={`${F.head} text-[0.92rem] font-bold truncate`} style={{ color: C.t1 }}>
                                                    {category.name}
                                                </span>
                                                {isSystem && <IcoShield style={{ color: C.t4, flexShrink: 0 }} />}
                                            </div>
                                            <div className={`${F.mono} text-[0.6rem] mt-0.5`} style={{ color: C.t4 }}>
                                                {usage} عملية
                                            </div>
                                        </div>

                                        {/* ★ أزرار Edit/Delete: تظهر بوضوح عند hover */}
                                        {!isSystem && (
                                            <div className="flex gap-1.5 shrink-0">
                                                <button type="button" title="تعديل" onClick={() => openEdit(category)}
                                                    className="flex h-7 w-7 items-center justify-center border transition-colors"
                                                    style={{ borderColor: C.b, color: C.t3 }}
                                                    onMouseEnter={e => { e.currentTarget.style.color = C.gold; e.currentTarget.style.borderColor = `${C.gold}66`; }}
                                                    onMouseLeave={e => { e.currentTarget.style.color = C.t3; e.currentTarget.style.borderColor = C.b; }}>
                                                    <IcoEdit />
                                                </button>
                                                <button type="button" title="حذف" onClick={() => setConfirmDelete(category)}
                                                    className="flex h-7 w-7 items-center justify-center border transition-colors"
                                                    style={{ borderColor: C.b, color: C.t3 }}
                                                    onMouseEnter={e => { e.currentTarget.style.color = C.red; e.currentTarget.style.borderColor = `${C.red}66`; }}
                                                    onMouseLeave={e => { e.currentTarget.style.color = C.t3; e.currentTarget.style.borderColor = C.b; }}>
                                                    <IcoDel />
                                                </button>
                                            </div>
                                        )}

                                        {/* ★ TOP badge — تبقى لأنها تضيف قيمة */}
                                        {isTop && (
                                            <span className={`${F.mono} text-[0.52rem] font-bold tracking-[1px] px-1.5 py-0.5 border flex items-center gap-1 shrink-0`}
                                                style={{ borderColor: `${C.amber}66`, color: C.amber, background: `${C.amber}15` }}>
                                                <IcoTrend /> TOP
                                            </span>
                                        )}
                                    </div>

                                    {/* ★ شريط التقدم: مسار محايد + تعبئة بشفافية 0.75 */}
                                    <div className="mt-3 h-1 rounded-full overflow-hidden"
                                        style={{ background: `${C.b}88` }}>
                                        <div className="h-full rounded-full transition-all duration-500"
                                            style={{
                                                width: `${pct}%`,
                                                background: color,
                                                opacity: 0.75,
                                            }} />
                                    </div>
                                </div>
                            );
                        })}

                        {/* ══ بطاقة إضافة جديدة — إطار متقطع محايد (t4) ══ */}
                        <button type="button" onClick={openCreate}
                            className="flex min-h-[120px] flex-col items-center justify-center gap-2 border-2 border-dashed transition-colors hover:bg-white/[0.03]"
                            style={{ borderColor: `${C.t4}55` }}
                            onMouseEnter={e => e.currentTarget.style.borderColor = `${C.t4}99`}
                            onMouseLeave={e => e.currentTarget.style.borderColor = `${C.t4}55`}>
                            <span style={{ color: C.t3, opacity: 0.7 }}><PlusIcon width="22" height="22" /></span>
                            <span className={`${F.ar} text-[0.82rem] font-bold`} style={{ color: C.t3 }}>
                                تصنيف جديد
                            </span>
                        </button>
                    </div>
                )}

                {/* ══ MODAL — هيكل موحّد ══ */}
                {isModalOpen && (
                    <ModalShell open onClose={() => setIsModalOpen(false)}
                        title={modalMode === 'edit' ? `تعديل: ${data.name || '—'}` : 'تصنيف جديد'} maxWidth="460px">
                            <form onSubmit={handleSubmit} className="flex flex-col gap-4 p-5">
                                {/* معاينة حية */}
                                <div className="flex items-center gap-3 border p-3" style={{ borderColor: C.b, background: C.card2 }}>
                                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-md"
                                        style={{ background: `${data.color_hex}14`, color: data.color_hex }}>
                                        <PreviewIcon width="20" height="20" />
                                    </div>
                                    <div className="min-w-0 flex-1">
                                        <div className={`${F.head} text-[0.95rem] font-bold truncate`} style={{ color: C.t1 }}>
                                            {data.name || 'اسم التصنيف'}
                                        </div>
                                        <div className={`${F.mono} text-[0.6rem] tracking-[1px] uppercase truncate mt-0.5`} style={{ color: data.color_hex }}>
                                            {data.icon}
                                        </div>
                                    </div>
                                </div>

                                {/* الاسم */}
                                <div className="flex flex-col gap-1.5">
                                    <label className={`${F.mono} text-[0.6rem] tracking-[2px] uppercase`} style={{ color: C.t4 }}>
                                        // اسم التصنيف
                                    </label>
                                    <input type="text" value={data.name} onChange={(e) => setData('name', e.target.value)}
                                        placeholder="مثال: رياضة، صحة، طعام..." required
                                        className={`${F.ar} border px-3 py-2.5 text-[0.82rem] outline-none transition-colors focus:brightness-125`}
                                        style={{ background: C.card2, borderColor: errors.name ? C.red : C.b, color: C.t1 }} />
                                    {errors.name && <div className={`${F.mono} text-[0.65rem]`} style={{ color: C.red }}>{errors.name}</div>}
                                </div>

                                {/* الأيقونة */}
                                <div className="flex flex-col gap-1.5">
                                    <label className={`${F.mono} text-[0.6rem] tracking-[2px] uppercase`} style={{ color: C.t4 }}>
                                        // الأيقونة
                                    </label>
                                    <div className="grid grid-cols-7 gap-1.5 border p-2" style={{ borderColor: C.b, background: C.card2 }}>
                                        {ICON_KEYS.map(key => {
                                            const Ic = CAT_ICONS[key];
                                            const active = data.icon === key;
                                            return (
                                                <button type="button" key={key} title={key} onClick={() => setData('icon', key)}
                                                    className="flex aspect-square items-center justify-center border rounded-sm transition-all"
                                                    style={{
                                                        borderColor: active ? data.color_hex : C.b,
                                                        background: active ? `${data.color_hex}15` : 'transparent',
                                                        color: active ? data.color_hex : C.t3,
                                                    }}>
                                                    <Ic />
                                                </button>
                                            );
                                        })}
                                    </div>
                                </div>

                                {/* اللون */}
                                <div className="flex flex-col gap-1.5">
                                    <label className={`${F.mono} text-[0.6rem] tracking-[2px] uppercase`} style={{ color: C.t4 }}>
                                        // اللون
                                    </label>
                                    <div className="flex flex-wrap gap-2 border p-3" style={{ borderColor: C.b, background: C.card2 }}>
                                        {PALETTE.map(c => (
                                            <button type="button" key={c} title={c} onClick={() => setData('color_hex', c)}
                                                className="h-8 w-8 rounded-sm border-2 transition-all hover:scale-110"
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
                                    {modalMode === 'edit' ? '// تحديث //' : '// حفظ //'}
                                </ModalSubmit>
                            </form>
                    </ModalShell>
                )}

                {/* ══ تأكيد الحذف — مودال موحّد ══ */}
                <ConfirmDeleteModal
                    open={!!confirmDelete}
                    onClose={() => setConfirmDelete(null)}
                    onConfirm={confirmDeleteAction}
                    subject={confirmDelete?.name}
                    subjectColor={confirmDelete?.color_hex}
                    message="هل تريد حذف التصنيف:"
                    warning="هذا الإجراء لا يمكن التراجع عنه. العمليات المرتبطة بهذا التصنيف ستبقى لكنها لن تظهر تحت أي فئة."
                />
            </div>
        </AuthenticatedLayout>
    );
}