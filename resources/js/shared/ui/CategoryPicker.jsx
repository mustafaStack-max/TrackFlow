// resources/js/shared/ui/CategoryPicker.jsx
/* ★★ منتقي الفئات الذكي — بديل <select> التقليدي ★★
 *
 * المشكلة التي يحلها:
 *   قائمة منسدلة أصلية بلا بحث، مرتبة أبجديًا — إيجاد الفئة فيها
 *   تمرير وتمشيط طويل، خصوصًا مع عشرات الفئات.
 *
 * الحل:
 *  1) بحث فوري بتطبيع عربي (تشكيل/همزات/تاء مربوطة...) يعمل مع أي إملاء.
 *  2) ترتيب ذكي: score = (استعمال آخر 90 يومًا × 2) + مكافأة حداثة
 *     — الفئة الأكثر استعمالًا في القمة، بلا تمرير.
 *  3) شرائح "الأكثر استعمالًا" فوق القائمة — اختارها بلمسة واحدة.
 *  4) لوحة مفاتيح كاملة: أسهم/Enter/Esc — اليد لا تترك لوحة المفاتيح.
 *  5) إنشاء فئة جديدة inline إن لم توجد — بلا مغادرة النافذة أو فقدان
 *     ما كتبته (preserveState).
 *  6) allowClear: زر مسح بجوار المختار حيث يُسمح بلا فئة
 *     (مثل نافذة الميزانية: إلغاء الفئة = ميزانية شاملة).
 *
 * الأداء:
 *  - الإحصاءات (usage_90d / last_used_at) تُحسب في استعلام واحد في الخلفية.
 *  - النصوص المطبَّعة تُحسب مرة واحدة لكل قائمة (useMemo) لا مع كل ضغطة.
 *  - القائمة المعروضة مقيدة بـ 100 صف + كل شيء memoized.
 *  - اللوحة عبر Portal بلا إزاحة داخل نافذة ذات تمرير.
 */
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { router } from '@inertiajs/react';
import { COLORS as C, FONT as F } from '@/shared/lib/theme';

const MAX_ROWS = 100;
const CHIPS_COUNT = 6;

/* ── تطبيع النص للبحث (عربي + لاتيني) ── */
const norm = (s) => String(s || '')
    .toLowerCase()
    .replace(/[\u0640\u064B-\u065F\u0670]/g, '')   // تطويل + تشكيل
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[^\p{L}\p{N} ]/gu, '')               // إبقاء الحروف والأرقام فقط
    .replace(/\s+/g, ' ')
    .trim();

/* ── درجة الفئة: تكرار الاستخدام + حداثته ── */
const scoreOf = (c) => {
    const usage = Number(c.usage_90d || 0);
    let recency = 0;
    if (c.last_used_at) {
        const days = (Date.now() - new Date(c.last_used_at).getTime()) / 86400000;
        if (days <= 7) recency = 5;
        else if (days <= 30) recency = 2;
        else if (days <= 90) recency = 1;
    }
    return usage * 2 + recency;
};

const byScoreThenName = (a, b) =>
    (scoreOf(b) - scoreOf(a)) || String(a.name).localeCompare(String(b.name), 'ar');

/* ── أيقونات صغيرة ── */
const IcoSearch = (p) => (<svg width="13" height="13" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" {...p}><circle cx="9" cy="9" r="6" /><path d="M13.5 13.5L18 18" strokeLinecap="round" /></svg>);
const IcoPlus = (p) => (<svg width="12" height="12" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" {...p}><path d="M10 4v12M4 10h12" strokeLinecap="round" /></svg>);
const IcoChevron = (p) => (<svg width="12" height="12" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" {...p}><path d="M6 8l4 4 4-4" strokeLinecap="round" strokeLinejoin="round" /></svg>);

/* ================================================================== */

function CategoryPicker({ value, onChange, categories = [], error, placeholder = 'اختر فئة', allowClear = false }) {
    const [open, setOpen] = useState(false);
    const [query, setQuery] = useState('');
    const [active, setActive] = useState(0);
    const [creating, setCreating] = useState(false);
    const [createMsg, setCreateMsg] = useState(null);
    const [rect, setRect] = useState(null);

    const fieldRef = useRef(null);
    const panelRef = useRef(null);
    const inputRef = useRef(null);
    const rowRefs = useRef({});

    /* ── النصوص المطبَّعة مرة واحدة ── */
    const normed = useMemo(
        () => categories.map((c) => ({ c, n: norm(c.name) })),
        [categories],
    );

    /* ── القائمة المرتبة: بحث ← (مطابقة بادئة ثم تضمين) ثم الدرجة ── */
    const list = useMemo(() => {
        const q = norm(query);
        if (!q) return [...categories].sort(byScoreThenName);
        const hits = [];
        for (const { c, n } of normed) {
            const i = n.indexOf(q);
            if (i === -1) continue;
            hits.push({ c, rank: i === 0 ? 0 : 1 });
        }
        hits.sort((a, b) => a.rank - b.rank || scoreOf(b.c) - scoreOf(a.c));
        return hits.map((h) => h.c);
    }, [query, categories, normed]);

    const visible = useMemo(() => list.slice(0, MAX_ROWS), [list]);
    const hiddenCount = list.length - visible.length;

    /* ── شرائح الأكثر استعمالًا (بلا بحث فقط) ── */
    const chips = useMemo(() => (
        query.trim() === ''
            ? [...categories].sort(byScoreThenName).filter((c) => scoreOf(c) > 0).slice(0, CHIPS_COUNT)
            : []
    ), [categories, query]);

    const selected = useMemo(
        () => categories.find((c) => String(c.id) === String(value)) || null,
        [categories, value],
    );

    /* ── فتح/إغلاق ── */
    const openPanel = useCallback(() => {
        setOpen(true);
        setActive(0);
        setQuery('');
        setCreateMsg(null);
    }, []);

    const closePanel = useCallback(() => {
        setOpen(false);
        setQuery('');
        setCreateMsg(null);
    }, []);

    const pick = useCallback((c) => {
        onChange(c.id);
        closePanel();
    }, [onChange, closePanel]);

    /* ── موضع اللوحة (Portal) — يتتبع الحقل عند التمرير/التحجيم ── */
    useEffect(() => {
        if (!open) return undefined;
        const update = () => { if (fieldRef.current) setRect(fieldRef.current.getBoundingClientRect()); };
        update();
        window.addEventListener('resize', update);
        document.addEventListener('scroll', update, true);
        return () => {
            window.removeEventListener('resize', update);
            document.removeEventListener('scroll', update, true);
        };
    }, [open]);

    /* ── إغلاق عند النقر خارج الحقل واللوحة ── */
    useEffect(() => {
        if (!open) return undefined;
        const onDown = (e) => {
            if (fieldRef.current?.contains(e.target)) return;
            if (panelRef.current?.contains(e.target)) return;
            closePanel();
        };
        document.addEventListener('mousedown', onDown);
        return () => document.removeEventListener('mousedown', onDown);
    }, [open, closePanel]);

    /* ── إبراز الصف النشط داخل التمرير ── */
    useEffect(() => {
        rowRefs.current[active]?.scrollIntoView({ block: 'nearest' });
    }, [active]);

    /* ── التركيز على البحث عند الفتح ── */
    useEffect(() => {
        if (open) inputRef.current?.focus();
    }, [open]);

    /* ── لوحة المفاتيح ── */
    const onSearchKey = useCallback((e) => {
        if (e.key === 'ArrowDown') {
            e.preventDefault();
            setActive((i) => Math.min(i + 1, visible.length - 1));
        } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setActive((i) => Math.max(i - 1, 0));
        } else if (e.key === 'Enter') {
            e.preventDefault();
            const c = visible[active];
            if (c) pick(c);
        } else if (e.key === 'Escape' || e.key === 'Tab') {
            closePanel();
        }
    }, [visible, active, pick, closePanel]);

    /* ── إنشاء فئة جديدة inline بلا فقدان حالة النافذة ── */
    const handleCreate = useCallback(() => {
        const name = query.trim().slice(0, 30);
        if (!name || creating) return;
        setCreating(true);
        setCreateMsg(null);
        router.post(route('categories.store'), { name }, {
            preserveState: true,
            preserveScroll: true,
            onSuccess: (page) => {
                const fresh = page.props?.categories
                    || page.props?.quickAdd?.categories
                    || [];
                const created = fresh.find((c) => norm(c.name) === norm(name));
                if (created) onChange(created.id);
                closePanel();
            },
            onError: (errs) => {
                setCreateMsg(errs?.name || 'تعذر إنشاء الفئة');
            },
            onFinish: () => setCreating(false),
        });
    }, [query, creating, onChange, closePanel]);

    const showCreate = query.trim() !== '' && list.length === 0;

    /* ── مظهر الحقل ── */
    const fieldCls = `${F.ar} w-full flex items-center justify-between gap-2 border px-3 py-2 text-[0.8rem] text-right
        outline-none transition-colors cursor-pointer focus:border-[var(--focus-b)]`;

    /* ════════════════════════════════════════════════════════
     * العرض
     * ════════════════════════════════════════════════════════ */
    return (
        <div className="relative w-full">
            {/* حقل الزناد */}
            <button
                type="button"
                ref={fieldRef}
                onClick={() => (open ? closePanel() : openPanel())}
                aria-haspopup="listbox"
                aria-expanded={open}
                className={fieldCls}
                style={{
                    background: C.card2,
                    borderColor: error ? C.red : C.b,
                    color: selected ? C.t1 : C.t3,
                    '--focus-b': `${C.green}73`,
                }}
            >
                <span className="flex items-center gap-2 min-w-0">
                    {selected ? (
                        <>
                            <span className="w-2 h-2 rounded-full shrink-0" style={{ background: selected.color_hex || C.green }} />
                            <span className="truncate">{selected.name}</span>
                            {Number(selected.usage_90d || 0) > 0 && (
                                <span className={`${F.mono} text-[0.55rem] shrink-0`} style={{ color: C.t4 }}>×{selected.usage_90d}</span>
                            )}
                        </>
                    ) : (
                        <span className="truncate">{placeholder}</span>
                    )}
                </span>
                <span className="flex items-center gap-1.5 shrink-0">
                    {/* مسح الاختيار — لسماح بالميزانية الشاملة بلا فئة */}
                    {allowClear && selected && (
                        <span
                            role="button"
                            tabIndex={-1}
                            aria-label="مسح الاختيار"
                            onClick={(e) => { e.stopPropagation(); onChange(''); }}
                            onMouseEnter={(e) => { e.currentTarget.style.color = C.red; }}
                            onMouseLeave={(e) => { e.currentTarget.style.color = C.t3; }}
                            className="flex h-4 w-4 items-center justify-center transition-colors"
                            style={{ color: C.t3 }}
                        >
                            <svg width="10" height="10" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2"><path d="M5 5l10 10M15 5L5 15" strokeLinecap="round" /></svg>
                        </span>
                    )}
                    <IcoChevron style={{ color: C.t3, transform: open ? 'rotate(180deg)' : 'none', transition: 'transform .15s' }} />
                </span>
            </button>

            {error && <div className={`${F.mono} text-[0.68rem] mt-1`} style={{ color: C.red }}>{error}</div>}

            {/* لوحة الاختيار — Portal إلى body فلا تُقصّها نافذة ذات تمرير */}
            {open && rect && createPortal(
                <div
                    ref={panelRef}
                    dir="rtl"
                    className="fixed z-[2000] border shadow-2xl flex flex-col"
                    style={{
                        top: rect.bottom + 6,
                        left: rect.left,
                        width: rect.width,
                        maxHeight: 340,
                        background: C.card,
                        borderColor: C.bHot,
                    }}
                    role="listbox"
                    aria-label="فئات"
                >
                    {/* البحث */}
                    <div className="p-2 border-b shrink-0" style={{ borderColor: C.b, background: C.card2 }}>
                        <div className="flex items-center gap-2 border px-2 py-1.5" style={{ borderColor: C.b, background: C.card }}>
                            <IcoSearch style={{ color: C.t4, flexShrink: 0 }} />
                            <input
                                ref={inputRef}
                                dir="auto"
                                type="text"
                                value={query}
                                onChange={(e) => { setQuery(e.target.value); setActive(0); setCreateMsg(null); }}
                                onKeyDown={onSearchKey}
                                placeholder="ابحث... (اسم الفئة)"
                                className={`${F.ar} w-full bg-transparent outline-none text-[0.78rem]`}
                                style={{ color: C.t1 }}
                            />
                            {query && (
                                <button type="button" onClick={() => { setQuery(''); inputRef.current?.focus(); setActive(0); }}
                                    className="text-[0.7rem] shrink-0 hover:opacity-80" style={{ color: C.t3 }}>✕</button>
                            )}
                        </div>
                    </div>

                    {/* شرائح الأكثر استعمالًا */}
                    {chips.length > 0 && (
                        <div className="px-2 pt-2 pb-1 shrink-0">
                            <div className={`${F.mono} text-[0.55rem] tracking-[2px] uppercase mb-1.5`} style={{ color: C.t4 }}>
                                الأكثر استعمالًا
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                                {chips.map((c) => (
                                    <button
                                        key={c.id}
                                        type="button"
                                        onClick={() => pick(c)}
                                        className="flex items-center gap-1.5 border px-2 py-1 text-[0.7rem] transition-colors hover:brightness-125"
                                        style={{ borderColor: `${c.color_hex || C.green}55`, color: C.t2, background: `${c.color_hex || C.green}12` }}
                                    >
                                        <span className="w-1.5 h-1.5 rounded-full" style={{ background: c.color_hex || C.green }} />
                                        <span className={F.ar}>{c.name}</span>
                                        <span className={`${F.mono} text-[0.55rem]`} style={{ color: C.t4 }}>×{c.usage_90d || 0}</span>
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}

                    {/* القائمة */}
                    <div className="overflow-y-auto grow">
                        {visible.map((c, i) => {
                            const isActive = i === active;
                            const isSelected = String(c.id) === String(value);
                            const recentDays = c.last_used_at
                                ? (Date.now() - new Date(c.last_used_at).getTime()) / 86400000
                                : null;
                            return (
                                <button
                                    key={c.id}
                                    type="button"
                                    ref={(el) => { rowRefs.current[i] = el; }}
                                    role="option"
                                    aria-selected={isSelected}
                                    onMouseEnter={() => setActive(i)}
                                    onClick={() => pick(c)}
                                    className="w-full flex items-center gap-2 px-3 py-2 text-right transition-colors"
                                    style={{
                                        background: isActive ? `${C.green}14` : 'transparent',
                                        color: isActive ? C.t1 : C.t2,
                                    }}
                                >
                                    <span className="w-2 h-2 rounded-full shrink-0" style={{ background: c.color_hex || C.green }} />
                                    <span className={`${F.ar} truncate grow text-[0.78rem]`} style={{ color: isSelected ? C.green : undefined }}>
                                        {c.name}
                                    </span>
                                    {recentDays !== null && recentDays <= 7 && (
                                        <span className="shrink-0 text-[0.5rem] px-1 border" style={{ color: C.gold, borderColor: `${C.gold}44` }}>حديث</span>
                                    )}
                                    {Number(c.usage_90d || 0) > 0 && (
                                        <span className={`${F.mono} text-[0.55rem] shrink-0`} style={{ color: C.t4 }}>×{c.usage_90d}</span>
                                    )}
                                </button>
                            );
                        })}

                        {hiddenCount > 0 && (
                            <div className={`${F.mono} px-3 py-1.5 text-[0.6rem] text-center`} style={{ color: C.t4 }}>
                                +{hiddenCount} أخرى — حسّن البحث لتضييقها
                            </div>
                        )}

                        {/* لا نتائج */}
                        {list.length === 0 && (
                            <div className="px-3 py-4 text-center">
                                <div className={`${F.ar} text-[0.75rem]`} style={{ color: C.t3 }}>
                                    لا فئة تطابق «{query.trim()}»
                                </div>
                            </div>
                        )}
                    </div>

                    {/* إنشاء فئة جديدة inline */}
                    {(showCreate || creating || createMsg) && (
                        <div className="p-2 border-t shrink-0" style={{ borderColor: C.b, background: C.card2 }}>
                            {createMsg && (
                                <div className={`${F.ar} text-[0.65rem] mb-1.5`} style={{ color: C.red }}>{createMsg}</div>
                            )}
                            <button
                                type="button"
                                onClick={handleCreate}
                                disabled={creating || query.trim() === ''}
                                className="w-full flex items-center justify-center gap-2 border py-1.5 text-[0.72rem] transition-colors hover:brightness-125 disabled:opacity-50"
                                style={{ borderColor: `${C.green}44`, color: C.green, background: C.greenTrace }}
                            >
                                <IcoPlus />
                                <span className={F.ar}>
                                    {creating ? 'جارٍ الإنشاء...' : `إنشاء فئة «${query.trim()}»`}
                                </span>
                            </button>
                        </div>
                    )}

                    {/* تذييل العد */}
                    <div className="px-3 py-1 border-t shrink-0 flex items-center justify-between" style={{ borderColor: C.b, background: C.card2 }}>
                        <span className={`${F.mono} text-[0.55rem]`} style={{ color: C.t4 }}>
                            {list.length} فئة
                        </span>
                        <span className={`${F.mono} text-[0.55rem]`} style={{ color: C.t4 }}>
                            ↑↓ للتنقل · Enter للاختيار · Esc للإغلاق
                        </span>
                    </div>
                </div>,
                document.body,
            )}
        </div>
    );
}

export default memo(CategoryPicker);
