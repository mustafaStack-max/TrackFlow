import { Head, router, usePage } from '@inertiajs/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import Sidebar from '@/Components/Sidebar';
import QuickAddTransaction from '@/Components/QuickAddTransaction';
import { COLORS as C, FONT as F, getTheme, toggleTheme } from '@/shared/lib/theme';
import useNotifications from '@/shared/hooks/useNotifications';
import useGlobalSearch from '@/shared/hooks/useGlobalSearch';
import useFocusTrap from '@/shared/hooks/useFocusTrap';
import ToastStack from '@/shared/ui/ToastStack';
import { FlashToast } from '@/shared/ui/ToastCard';
import NotificationCenter from '@/shared/ui/NotificationCenter';

const IcoSearch = (p) => (<svg width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" {...p}><circle cx="9" cy="9" r="6" /><path d="M13.5 13.5L18 18" strokeLinecap="round" /></svg>);
const IcoBell = (p) => (<svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" {...p}><path d="M5 9a5 5 0 0 1 10 0c0 5 2 6 2 6H3s2-1 2-6" strokeLinejoin="round" /><path d="M8.5 17.5a1.7 1.7 0 0 0 3 0" strokeLinecap="round" /></svg>);
/* ★ أيقونة الشمس الجديدة — أبسط وأكثر احترافية */
const IcoSun = (p) => (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" {...p}>
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2.8v2.1M12 19.1v2.1M2.8 12h2.1M19.1 12h2.1M5.5 5.5l1.5 1.5M17 17l1.5 1.5M5.5 18.5L7 17M17 7l1.5-1.5" />
    </svg>
);
const IcoMoon = (p) => (<svg width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" {...p}><path d="M17 12.5A7.5 7.5 0 1 1 7.5 3 6 6 0 0 0 17 12.5z" strokeLinejoin="round" /></svg>);
const IcoUser = (p) => (<svg width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" {...p}><circle cx="10" cy="7" r="3.5" /><path d="M3.5 17c.8-3.2 3.4-5 6.5-5s5.7 1.8 6.5 5" strokeLinecap="round" /></svg>);
const IcoGear = (p) => (<svg width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" {...p}><circle cx="10" cy="10" r="2.4" /><path d="M10 2.5v2M10 15.5v2M17.5 10h-2M4.5 10h-2M15.3 4.7l-1.4 1.4M6.1 13.9l-1.4 1.4M15.3 15.5l-1.7-1.7M6.1 6.1L4.7 4.7" strokeLinecap="round" /></svg>);
const IcoLogout = (p) => (<svg width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" {...p}><path d="M12 3H4v14h8M8 10h9M14 6.5L17.5 10 14 13.5" strokeLinecap="round" strokeLinejoin="round" /></svg>);
const IcoChevron = (p) => (<svg width="10" height="10" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" {...p}><path d="M5 8l5 5 5-5" strokeLinecap="round" strokeLinejoin="round" /></svg>);

export default function AuthenticatedLayout({ children }) {
    const { props } = usePage();
    const user = props.auth?.user ?? props.user ?? null;

    /* ★ بيانات زر العملية السريعة (مشتركة من الـ Middleware) */
    const quick = props.quickAdd ?? { categories: [], accounts: [] };

    const [theme, setTheme] = useState(getTheme());
    const [sidebarOpen, setSidebarOpen] = useState(false);
    const [notifOpen, setNotifOpen] = useState(false);
    const [menuOpen, setMenuOpen] = useState(false);
    const [searchOpen, setSearchOpen] = useState(false);
    const [bellShake, setBellShake] = useState(false);
    const notifRef = useRef(null);
    const menuRef = useRef(null);
    const searchRef = useRef(null);

    /* ★ البحث الشامل الفعلي (Ctrl+K) — نفس حالة فتح النافذة */
    const search = useGlobalSearch();

    /* ★ a11y: حصر التركز داخل نافذة البحث (حقل الإدخال autoFocus
       يستقبل التركز الأولي أصلًا — الهوك يبقيه داخل الحدود) */
    const searchTrap = useFocusTrap(searchOpen);

    /* ★ صوت تنبيه خفيف عند وصول إشعار جديد */
    const playNotifSound = () => {
        try {
            const ctx = new (window.AudioContext || window.webkitAudioContext)();
            const o = ctx.createOscillator();
            const g = ctx.createGain();
            o.connect(g); g.connect(ctx.destination);
            o.type = 'sine';
            o.frequency.setValueAtTime(880, ctx.currentTime);
            o.frequency.exponentialRampToValueAtTime(440, ctx.currentTime + 0.1);
            g.gain.setValueAtTime(0.15, ctx.currentTime);
            g.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.3);
            o.start();
            o.stop(ctx.currentTime + 0.3);
        } catch (e) { /* ignore */ }
    };

    /* ★ إذن المتصفح: عند أول تفاعل فقط — لا يُطلب فور تحميل الصفحة (كان يُحظر غالبًا) */
    useEffect(() => {
        if (!('Notification' in window) || Notification.permission !== 'default') return;
        const ask = () => {
            Notification.requestPermission();
            ['click', 'keydown'].forEach(ev => document.removeEventListener(ev, ask));
        };
        ['click', 'keydown'].forEach(ev => document.addEventListener(ev, ask, { once: false }));
        return () => ['click', 'keydown'].forEach(ev => document.removeEventListener(ev, ask));
    }, []);

    /* ★ عند وصول إشعار جديد (كشف بالمعرّف): Toast + صوت + اهتزاز الجرس + إشعار متصفح */
    const onNewNotification = useCallback((n) => {
        /* Toast — آخر 3 فقط كي لا تغرق الشاشة */
        setToasts(prev => (prev.some(t => t.id === n?.id) ? prev : [...prev.slice(-2), n]));
        playNotifSound();
        setBellShake(true);
        setTimeout(() => setBellShake(false), 1200);
        if ('Notification' in window && Notification.permission === 'granted' && document.hidden) {
            try {
                new Notification('TrackFlow', { body: n?.title || n?.message || 'لديك إشعار جديد', icon: '/favicon.ico' });
            } catch { /* ignore */ }
        }
    }, []);

    /* ★ مركز الإشعارات الجديد (بولينغ تكيّفي + كشف بالمعرّف + Toast) */
    const notif = useNotifications({ onNewNotification });
    const [toasts, setToasts] = useState([]);
    const dismissToast = useCallback((id) => setToasts(prev => prev.filter(t => t.id !== id)), []);
    const unreadCount = notif.unreadCount;

    /* ★ فتح مركز الإشعارات = "شوهدتها" — تعليم الكل مقروءًا فورًا،
       فيزول الرقم فوق الجرس وتعود القائمة لحالة الهدوء.
       يشمل أيضًا ما يصل جديدًا بينما المركز مفتوح (المستخدم يراه مباشرة) */
    useEffect(() => {
        if (notifOpen && notif.unreadCount > 0) notif.markAllRead();
    }, [notifOpen, notif.unreadCount, notif.markAllRead]);

    /* ★ إغلاق المركز = تحديث فوري من الخادم — يضمن أن الحالة المعروضة
       (والرقم فوق الجرس) مطابقة للحقيقة قبل أن يغادر المستخدم القائمة */
    useEffect(() => {
        if (!notifOpen && notif.status === 'live') notif.refresh?.();
    }, [notifOpen]); // eslint-disable-line react-hooks/exhaustive-deps

    /* إغلاق القوائم عند النقر خارجها */
    useEffect(() => {
        const down = (e) => {
            if (notifRef.current && !notifRef.current.contains(e.target)) setNotifOpen(false);
            if (menuRef.current && !menuRef.current.contains(e.target)) setMenuOpen(false);
        };
        document.addEventListener('mousedown', down);
        return () => document.removeEventListener('mousedown', down);
    }, []);

    /* اختصارات لوحة المفاتيح: Ctrl+K بحث، Escape إغلاق كل القوائم */
    useEffect(() => {
        const onKey = (e) => {
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
                e.preventDefault();
                setSearchOpen(true);
                requestAnimationFrame(() => searchRef.current?.focus());
            }
            if (e.key === 'Escape') { setSearchOpen(false); setNotifOpen(false); setMenuOpen(false); }
        };
        document.addEventListener('keydown', onKey);
        return () => document.removeEventListener('keydown', onKey);
    }, []);

    const onToggleTheme = () => {
        const next = toggleTheme();
        setTheme(next);
        window.location.reload();
    };

    const logout = () => { router.post(route('logout')); };
    const displayName = user?.username ?? user?.name ?? 'حسابي';
    const initials = String(displayName).trim().split(/\s+/).slice(0, 2).map((n) => n[0]).join('').toUpperCase() || 'U';

    return (
        <div dir="rtl" className={`${F.ar} min-h-screen`} style={{ background: C.void, color: C.t1 }}>
            <Head title="TrackFlow">
                <link rel="preconnect" href="https://fonts.googleapis.com" />
                <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
                <link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@400;500;600;700&family=Rajdhani:wght@500;600;700&family=Share+Tech+Mono&display=swap" rel="stylesheet" />
                <style>{`
                    @keyframes bellShake {
                        0%, 100% { transform: rotate(0); }
                        15% { transform: rotate(15deg); }
                        30% { transform: rotate(-12deg); }
                        45% { transform: rotate(10deg); }
                        60% { transform: rotate(-8deg); }
                        75% { transform: rotate(5deg); }
                    }
                    .bell-shake { animation: bellShake 0.8s ease-in-out 2; transform-origin: 50% 0; }
                `}</style>
            </Head>

            {sidebarOpen && (
                <button type="button" aria-label="إغلاق" onClick={() => setSidebarOpen(false)}
                    className="fixed inset-0 z-[190] bg-black/60 lg:hidden" />
            )}
            <Sidebar mobileOpen={sidebarOpen} onMobileClose={() => setSidebarOpen(false)} />

            <div className="min-h-screen transition-all duration-300 lg:mr-[240px] [.sidebar-collapsed_&]:lg:mr-[68px]">
                <header className="sticky top-0 z-[150] flex h-14 items-center gap-3 border-b px-4 lg:px-6 backdrop-blur-md"
                    style={{ borderColor: C.b, background: `${C.card}E6` }}>

                    <button type="button" onClick={() => setSidebarOpen(true)} aria-label="القائمة"
                        className="flex h-9 w-9 items-center justify-center border lg:hidden" style={{ borderColor: C.b, color: C.t3 }}>
                        <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M3 6h14M3 10h14M3 14h14" strokeLinecap="round" /></svg>
                    </button>

                    <button type="button" onClick={() => { setSearchOpen(true); requestAnimationFrame(() => searchRef.current?.focus()); }}
                        aria-label="فتح البحث الشامل (اختصار لوحة المفاتيح Control+K)"
                        className="hidden md:flex h-9 flex-1 max-w-xl items-center gap-2.5 border px-3 transition-colors hover:bg-white/[0.04]"
                        style={{ borderColor: C.b, background: C.card2 }}>
                        <span style={{ color: C.t4 }}><IcoSearch /></span>
                        <span className={`${F.ar} flex-1 text-start text-[0.72rem]`} style={{ color: C.t4 }}>ابحث عن معاملة، حساب أو تقرير...</span>
                        <kbd className={`${F.mono} text-[0.55rem] tracking-[1px] border px-1.5 py-0.5`} style={{ borderColor: C.b, color: C.t4 }}>CTRL K</kbd>
                    </button>

                    <div className="ms-auto flex items-center gap-1">

                        {/* ★ الجرس + مركز الإشعارات الجديد */}
                        <div className="relative" ref={notifRef}>
                            <button type="button" aria-label={unreadCount > 0 ? `الإشعارات، ${unreadCount} غير مقروء` : 'الإشعارات، لا غير مقروء'} title="الإشعارات" onClick={() => setNotifOpen(v => !v)}
                                className={`relative flex h-9 w-9 items-center justify-center rounded-md transition-colors hover:bg-white/[0.06] ${bellShake ? 'bell-shake' : ''}`}
                                style={{ color: unreadCount > 0 ? C.red : C.t3 }}>
                                <IcoBell />
                                {unreadCount > 0 && (
                                    <>
                                        <span className="absolute top-0 left-0 flex h-4 min-w-[16px] items-center justify-center rounded-full px-1"
                                            role="status" aria-label={`${unreadCount} إشعار غير مقروء`}
                                            style={{ background: C.red, color: '#fff' }}>
                                            <span className={`${F.mono} text-[0.55rem] font-bold`} aria-hidden="true">{unreadCount}</span>
                                        </span>
                                        <span className="absolute top-0 left-0 h-4 w-4 animate-ping rounded-full" style={{ background: C.red, opacity: 0.35 }} />
                                    </>
                )}
                            </button>
                            <NotificationCenter
                                open={notifOpen}
                                onClose={() => setNotifOpen(false)}
                                items={notif.items}
                                unreadCount={notif.unreadCount}
                                hasMore={notif.hasMore}
                                loadingMore={notif.loadingMore}
                                loadMore={notif.loadMore}
                                markOneRead={notif.markOneRead}
                                markAllRead={notif.markAllRead}
                                status={notif.status}
                                lastSyncedAt={notif.lastSyncedAt}
                            />
                        </div>

                        {/* ★ الثيم */}
                        <button type="button" onClick={onToggleTheme}
                            aria-label={theme === 'dark' ? 'تفعيل الوضع الفاتح' : 'تفعيل الوضع الداكن'}
                            className="flex h-9 w-9 items-center justify-center rounded-md transition-colors hover:bg-white/[0.06]"
                            style={{ color: theme === 'dark' ? C.amber : C.cyan }}>
                            {theme === 'dark' ? <IcoSun /> : <IcoMoon />}
                        </button>


                        {/* ★★ زر العملية السريعة — آخر حاجة في الهيدر ★★ */}
                        <div className="ms-1">
                            <QuickAddTransaction
                                categories={quick.categories ?? []}
                                accounts={quick.accounts ?? []}
                            />
                        </div>
                    </div>
                </header>

                <main className="p-4 lg:p-6">
                    <div className="mx-auto w-full max-w-[1600px]">{children}</div>
                </main>
            </div>

            {/* ★ نافذة البحث الشامل (Ctrl+K) — نتائج حقيقية من /search */}
            {searchOpen && (
                <div className="fixed inset-0 z-[500] flex items-start justify-center bg-black/70 px-4 pt-[12vh]"
                    onMouseDown={(e) => { if (e.target === e.currentTarget) { setSearchOpen(false); search.setQuery(''); } }}>
                    <div ref={searchTrap.ref} role="dialog" aria-modal="true" aria-label="البحث الشامل"
                        className="w-full max-w-[600px] border shadow-2xl" style={{ background: C.card, borderColor: C.bHot }}>
                        <div className="flex items-center gap-3 border-b px-4" style={{ borderColor: C.b }}>
                            <span style={{ color: C.t4 }}><IcoSearch /></span>
                            <input ref={searchRef} autoFocus type="text" placeholder="ابحث في TrackFlow..."
                                value={search.query}
                                onChange={(e) => search.setQuery(e.target.value)}
                                className={`${F.ar} h-12 flex-1 bg-transparent text-[0.8rem] outline-none`} style={{ color: C.t1 }} />
                            {search.loading && (
                                <span className={`${F.mono} animate-pulse text-[0.58rem]`} style={{ color: C.cyan }}>...</span>
                            )}
                            <button type="button" onClick={() => { setSearchOpen(false); search.setQuery(''); }} className={`${F.mono} text-[0.58rem] border px-1.5 py-0.5`} style={{ borderColor: C.b, color: C.t4 }}>ESC</button>
                        </div>
                        <div className="max-h-[50vh] overflow-y-auto p-4">
                            {search.query.trim().length < 2 ? (
                                <>
                                    <div className={`${F.mono} mb-2.5 text-[0.58rem] tracking-[2px]`} style={{ color: C.t4 }}>// وصول سريع</div>
                                    <div className="grid gap-2 sm:grid-cols-2">
                                        {[['آخر المعاملات', '/transactions'], ['الحسابات', '/accounts'], ['الميزانية الشهرية', '/budgets'], ['التحليلات', '/analytics']].map(([item, href]) => (
                                            <button key={item} type="button" onClick={() => { setSearchOpen(false); router.get(href); }}
                                                className={`${F.ar} border px-3 py-2.5 text-start text-[0.72rem] transition-colors hover:bg-white/[0.04]`}
                                                style={{ borderColor: C.b, color: C.t2, background: C.card2 }}>
                                                {item}
                                            </button>
                                        ))}
                                    </div>
                                    <div className={`${F.mono} mt-3 text-[0.56rem]`} style={{ color: C.t4 }}>
                                        // اكتب حرفين أو أكثر للبحث في معاملاتك وحساباتك وفئاتك وأهدافك
                                    </div>
                                </>
                            ) : search.error ? (
                                <div className={`${F.ar} py-6 text-center text-[0.72rem]`} style={{ color: C.red }}>
                                    تعذر البحث — تحقق من الاتصال ثم أعد المحاولة.
                                </div>
                            ) : search.loading ? (
                                <div className={`${F.ar} py-6 text-center text-[0.72rem]`} style={{ color: C.t4 }}>
                                    جارٍ البحث...
                                </div>
                            ) : search.results.length === 0 ? (
                                <div className={`${F.ar} py-6 text-center text-[0.72rem]`} style={{ color: C.t4 }}>
                                    لا نتائج مطابقة لـ«{search.query}».
                                </div>
                            ) : (
                                <div className="flex flex-col gap-1.5">
                                    {search.results.map((r) => (
                                        <button key={`${r.kind}-${r.href}`} type="button"
                                            onClick={() => { setSearchOpen(false); router.get(r.href); }}
                                            className="flex items-center justify-between gap-3 border px-3 py-2.5 text-start transition-colors hover:bg-white/[0.04]"
                                            style={{ borderColor: C.b, background: C.card2 }}>
                                            <span className="min-w-0 flex-1">
                                                <span className={`${F.ar} block truncate text-[0.74rem] font-medium`} style={{ color: C.t1 }}>
                                                    {r.title}
                                                </span>
                                                <span className={`${F.mono} block text-[0.56rem]`} style={{ color: C.t4 }}>
                                                    {r.subtitle}{r.date ? ` · ${r.date}` : ''}
                                                </span>
                                            </span>
                                            <span className={`${F.mono} shrink-0 border px-1.5 py-0.5 text-[0.54rem]`} style={{ borderColor: C.b, color: C.cyan }}>
                                                {r.kind === 'transaction' ? 'معاملة' : r.kind === 'account' ? 'حساب' : r.kind === 'category' ? 'فئة' : 'هدف'}
                                            </span>
                                        </button>
                                    ))}
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            )}
            {/* ★ إشعارات Toast منزلقة أسفل الشاشة */}
            <ToastStack toasts={toasts} dismiss={dismissToast} />

            {/* ★ بطاقة نجاح/خطأ عمليات الموقع (flash) — موضع أعلى الوسط */}
            <div className="pointer-events-none fixed top-5 left-1/2 z-[450] flex -translate-x-1/2 flex-col items-center gap-2">
                <FlashToast />
            </div>
        </div>
    );
}