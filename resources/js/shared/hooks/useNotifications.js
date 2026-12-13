import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { usePage } from '@inertiajs/react';
import { get, post } from '@/shared/lib/http';

/**
 * ★ useNotifications v2 — إعادة هندسة كاملة للقراءة/المزامنة.
 *
 * أعطال النسخة السابقة التي تُصلحها هذه:
 *  1) POST بلا CSRF → 419 صامت → تراجع تفاؤلي → الحالة "تعود" غير مقروءة
 *     ← الآن كل الطلبات عبر طبقة http بـ X-XSRF-TOKEN تلقائيًا.
 *  2) سباق البولينغ: ردّ GET قديم يصل بعد تعليم المستخدم فيُلغيه
 *     ← حاجز epoch: كل تعليم يرفع العداد؛ أي ردّ يحمل epoch أقدم يُتجاهَل.
 *  3) الاستبدال الكامل للقائمة يمحو حالة القراءة المعروضة محليًا
 *     ← دمج: الخادم مصدر الحقيقة *للإشعار نفسه*، لكن محليًا نحفظ العناصر
 *       فلا يختفي سطر قرأه المستخدم للتو.
 *  4) تحميل المزيد يطلب من أول القائمة (لا مؤشر before حقيقي)
 *     ← المؤشر before=<أصغر تاريخ> يُرسل للخادم لجلب الأقدم فعليًا.
 *  5) لا حالة مزامنة مرئية للمستخدم
 *     ← status: 'init'|'live'|'retry' + lastSyncedAt تُعرض في المركز.
 *
 * العقود:
 *  - ingest(ردّ) يمرّ من حاجز epoch واحد مشترك مع markRead — لا يوجد مسار
 *    يعلّم "مقروء" ثم يعود ليُلغيه لاحقًا؛ أحدث فعل (قراءة/جلب) هو الذي يفوز.
 *  - كشف الجديد بالمعرّف كما كان — القراءة لا تُلغي إشعارًا "جديدًا" أبدًا.
 */
export default function useNotifications({ onNewNotification } = {}) {
    const { props } = usePage();
    const shared = props.notifications ?? [];
    const sharedUnread = props.notificationsUnreadCount ?? 0;

    const [items, setItems] = useState(shared);
    const [unreadCount, setUnreadCount] = useState(sharedUnread);
    const [hasMore, setHasMore] = useState(false);
    const [loadingMore, setLoadingMore] = useState(false);
    const [status, setStatus] = useState('init'); // init|live|retry
    const [lastSyncedAt, setLastSyncedAt] = useState(null);

    /* ——— الحالة الحقيقية تعيش في refs — useState للعرض فقط — */
    const knownIds = useRef(new Set(shared.map(n => n.id)));
    const unreadRef = useRef(sharedUnread);
    const itemsRef = useRef(shared);
    const toastCb = useRef(onNewNotification);
    toastCb.current = onNewNotification;
    const epochRef = useRef(0);          /* عدّاد الحقبة — يرفعه كل تعديل محلي */
    const inFlightReads = useRef(0);     /* قراءات جارية — البولينغ يهادنها */

    /* مزامنة initial props (أول تحميل صفحة Inertia فقط) */
    useEffect(() => {
        const known = new Set(shared.map(n => n.id));
        knownIds.current = known;
        itemsRef.current = shared;
        setItems(shared);
        if (shared.length > 0) setStatus('live');
    }, [props.notifications]);

    useEffect(() => {
        unreadRef.current = sharedUnread;
        setUnreadCount(sharedUnread);
    }, [props.notificationsUnreadCount]);

    /* ★ إعادة حساب الأوقات النسبية محليًا كل 60 ثانية — بلا طلب شبكة */
    useEffect(() => {
        const t = setInterval(() => {
            setItems(prev => prev.map(n => n.created_at_iso ? { ...n, created_at: relativeFromIso(n.created_at_iso) } : n));
        }, 60000);
        return () => clearInterval(t);
    }, []);

    /* ————————————————————————————————
     * الدمج الأساسي: قائمة واردة من الخادم + قائمة محلية.
     * قاعدة: لكل معرّف — إن كان الخادم يراه مقروءًا أو رأيناه نحن مقروءًا
     * (بينما الردّ قد يكون أقدم من تعليمنا) فهو مقروء. عناصر محلية غير
     * موجودة عند الخادم تبقى (حذف الخادم ليس مطلبًا هنا — القوائم مُقيّدة بـ limit).
     * ———————————————————————————————— */
    const mergeServerList = useCallback((list, serverUnread, myEpoch) => {
        const byId = new Map();
        itemsRef.current.forEach(n => byId.set(n.id, n));
        list.forEach(server => {
            const local = byId.get(server.id);
            byId.set(server.id, local
                ? { ...server, read_at: server.read_at ?? local.read_at }
                : server);
        });

        const merged = [...byId.values()].sort(
            (a, b) => new Date(b.created_at_iso ?? 0) - new Date(a.created_at_iso ?? 0)
        );

        /* العدّ: إن كان هذا الردّ أحدث من آخر تعليم محلي فعدّ الخادم هو الحقيقة،
           وإلا نحتفظ بعدّنا (صفر غالبًا) — لا نُرجع "غير مقروء" بعد تعليم صحيح */
        const authoritative = myEpoch >= epochRef.current ? serverUnread : unreadRef.current;

        itemsRef.current = merged;
        knownIds.current = new Set(merged.map(n => n.id));
        setItems(merged);
        unreadRef.current = authoritative;
        setUnreadCount(authoritative);
        return merged;
    }, []);

    /* ★ معالج موحّد لكل ردّ GET (بولينغ/تحميل أولي) — مع حاجز epoch */
    const ingest = useCallback((payload, myEpoch) => {
        const list = Array.isArray(payload) ? payload : (payload?.notifications ?? []);
        const serverUnread = Array.isArray(payload)
            ? list.filter(n => !n.read_at).length
            : (payload?.unread_count ?? 0);

        /* كشف الجديد = غير معروف سابقًا — بغض النظر عن حالة قراءته */
        const fresh = list.filter(n => !knownIds.current.has(n.id));
        if (fresh.length > 0) fresh.forEach(n => toastCb.current?.(n));

        list.forEach(n => knownIds.current.add(n.id));

        const merged = mergeServerList(list, serverUnread, myEpoch);
        setHasMore(list.length >= PAGE_SIZE);
        return merged;
    }, [mergeServerList]);

    /* ————————————————————————————————
     * البولينغ التكيّفي — بلا نداءات متقاطعة، وإيقاف عند إخفاء التبويبة.
     * أثناء قراءات جارية (inFlightReads > 0) نتخطى الدورة كلها: لا معنى
     * لجلب حالة قد تكون أقدم من تعليم المستخدم الذي لم يُعتمد بعد.
     * ———————————————————————————————— */
    useEffect(() => {
        let stopped = false;
        let timer = null;
        let ticking = false;

        const tick = async () => {
            if (stopped) return;
            if (document.hidden || inFlightReads.current > 0) { schedule(); return; }

            ticking = true;
            const myEpoch = epochRef.current;
            try {
                const res = await get(route('notifications.index', { limit: PAGE_SIZE }));
                if (stopped) return;
                if (res.ok) {
                    ingest(res.data, myEpoch);
                    setStatus('live');
                } else if (res.status === 401 || res.status === 419) {
                    setStatus('retry'); /* جلسة منتهية — نحاول لاحقًا بلا قصف */
                } else {
                    setStatus('retry');
                }
                setLastSyncedAt(new Date().toISOString());
            } catch { setStatus('retry'); }
            ticking = false;
            schedule();
        };

        const schedule = () => {
            if (stopped) return;
            const interval = unreadRef.current > 0 ? 10_000 : 30_000;
            timer = setTimeout(tick, interval);
        };

        const onVisible = () => { if (!document.hidden && !ticking) { clearTimeout(timer); tick(); } };
        document.addEventListener('visibilitychange', onVisible);
        timer = setTimeout(tick, 3_000); /* أول مزامنة بعد 3 ث من التحميل */

        return () => {
            stopped = true;
            clearTimeout(timer);
            document.removeEventListener('visibilitychange', onVisible);
        };
    }, [ingest]);

    /* ★ تحميل المزيد — مؤشر before حقيقي: الأقدم من آخر ما نراه */
    const loadMore = useCallback(async () => {
        if (loadingMore || !hasMore) return;
        setLoadingMore(true);
        try {
            const oldest = itemsRef.current[itemsRef.current.length - 1];
            const before = oldest?.created_at_iso ?? '';
            const res = await get(route('notifications.index', { limit: 50, before }));
            if (res.ok) {
                const payload = res.data;
                const list = Array.isArray(payload) ? payload : (payload?.notifications ?? []);
                const myEpoch = epochRef.current;

                /* دمج بدون مساس بعدّ غير المقروء — هذا جلب أرشيفي */
                const byId = new Map();
                itemsRef.current.forEach(n => byId.set(n.id, n));
                list.forEach(server => {
                    const local = byId.get(server.id);
                    byId.set(server.id, local
                        ? { ...server, read_at: server.read_at ?? local.read_at }
                        : server);
                });
                const merged = [...byId.values()].sort(
                    (a, b) => new Date(b.created_at_iso ?? 0) - new Date(a.created_at_iso ?? 0)
                );
                itemsRef.current = merged;
                knownIds.current = new Set(merged.map(n => n.id));
                setItems(merged);
                setHasMore(list.length >= 50);
                void myEpoch; /* جلب أرشيفي — epoch لا يتغير هنا */
            }
        } catch { /* ignore */ }
        setLoadingMore(false);
    }, [loadingMore, hasMore]);

    /* ★ تعليم واحد كمقروء — تفاؤلي، محمي بـ epoch، مع rollback كامل */
    const markOneRead = useCallback(async (id) => {
        const item = itemsRef.current.find(n => n.id === id);
        if (!item || item.read_at) return;

        const prevItems = itemsRef.current;
        const prevUnread = unreadRef.current;
        const myEpoch = ++epochRef.current; /* رفع الحقبة يحمينا من ردود البولينغ الأقدم */

        /* تحديث تفاؤلي فوري */
        const next = prevItems.map(n => n.id === id ? { ...n, read_at: new Date().toISOString() } : n);
        itemsRef.current = next;
        setItems(next);
        const nextUnread = Math.max(0, prevUnread - 1);
        unreadRef.current = nextUnread;
        setUnreadCount(nextUnread);

        inFlightReads.current++;
        try {
            const res = await post(route('notifications.readOne', { notificationId: id }));
            if (!res.ok) throw new Error(res.status);
        } catch {
            /* فشل: إرجاع كامل — الرقم فوق الجرس يعود كما كان */
            if (epochRef.current === myEpoch) {
                itemsRef.current = prevItems;
                setItems(prevItems);
                unreadRef.current = prevUnread;
                setUnreadCount(prevUnread);
            }
        } finally {
            inFlightReads.current--;
        }
    }, []);

    /* ★ قراءة الكل — تفاؤلي + إعادة تثبيت بعد تأكيد الخادم */
    const markAllRead = useCallback(async () => {
        if (unreadRef.current === 0 && itemsRef.current.every(n => n.read_at)) return;

        const prevItems = itemsRef.current;
        const prevUnread = unreadRef.current;
        const myEpoch = ++epochRef.current;
        const stamp = new Date().toISOString();

        const next = prevItems.map(n => ({ ...n, read_at: n.read_at ?? stamp }));
        itemsRef.current = next;
        setItems(next);
        unreadRef.current = 0;
        setUnreadCount(0);

        inFlightReads.current++;
        try {
            const res = await post(route('notifications.readAll'));
            if (!res.ok) throw new Error(res.status);

            /* الخادم اعتمد — نعيد التثبيت فوق أي دمج طرأ أثناء الطلب */
            if (epochRef.current === myEpoch) {
                const confirmed = itemsRef.current.map(n => ({ ...n, read_at: n.read_at ?? stamp }));
                itemsRef.current = confirmed;
                setItems(confirmed);
                unreadRef.current = 0;
                setUnreadCount(0);
            }
        } catch {
            if (epochRef.current === myEpoch) {
                itemsRef.current = prevItems;
                setItems(prevItems);
                unreadRef.current = prevUnread;
                setUnreadCount(prevUnread);
            }
        } finally {
            inFlightReads.current--;
        }
    }, []);

    const unreadItems = useMemo(() => items.filter(n => !n.read_at), [items]);

    /* ★ مزامنة فورية عند الطلب (إغلاق المركز مثلًا) —
       تتجاوز مؤقت البولينغ لكنها تخضع لنفس الحواجز (epoch/القراءات الجارية) */
    const refresh = useCallback(() => {
        if (inFlightReads.current > 0) return; /* لا نتجاوز تعليمًا جاريًا */
        const myEpoch = epochRef.current;
        get(route('notifications.index', { limit: PAGE_SIZE }))
            .then(res => {
                if (res.ok) {
                    ingest(res.data, myEpoch);
                    setStatus('live');
                    setLastSyncedAt(new Date().toISOString());
                }
            })
            .catch(() => {});
    }, [ingest]);

    return {
        items, unreadCount, unreadItems, hasMore, loadingMore, status, lastSyncedAt,
        loadMore, markOneRead, markAllRead, refresh,
    };
}

const PAGE_SIZE = 15;

/* ★ "قبل 3 د" من ISO — بلا lib، بلا طلب شبكة */
export function relativeFromIso(iso) {
    if (!iso) return '';
    const then = new Date(iso).getTime();
    if (Number.isNaN(then)) return '';
    const secs = Math.max(0, (Date.now() - then) / 1000);
    if (secs < 45) return 'قبل لحظات';
    if (secs < 90) return 'قبل دقيقة';
    if (secs < 3600) return `قبل ${Math.round(secs / 60)} د`;
    if (secs < 7200) return 'قبل ساعة';
    if (secs < 86400) return `قبل ${Math.round(secs / 3600)} ساعة`;
    if (secs < 172800) return 'قبل يوم';
    return `قبل ${Math.round(secs / 86400)} أيام`;
}
