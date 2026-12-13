import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { usePage } from '@inertiajs/react';

/**
 * ★ useNotifications — العقل المدبّر لمركز الإشعارات.
 *
 * - بولينغ تكيّفي: 30 ثانية هدوءًا، و10 ثوانٍ عند وجود غير مقروء (وصول أسرع للتحديثات المهمة)
 * - كشف الجديد بالمعرّف (لا بالعدّ) — لا يفقد إشعارًا أبدًا، والقراءة لا تُلغيه
 * - يتوقف تمامًا عندما تكون التبويبة مخفية (visibilitychange)
 * - يعيد حساب الأوقات النسبية ("قبل 3 د") كل دقيقة بلا طلب شبكة
 * - يكشف الاستجابة بالشكل القديم (مصفوفة) والجديد ({notifications, unread_count}) معًا
 * - يطلق onNewToast لكل إشعار جديد فعلي (لنظام Toast)
 */
export default function useNotifications({ onNewNotification } = {}) {
    const { props } = usePage();
    const shared = props.notifications ?? [];
    const sharedUnread = props.notificationsUnreadCount ?? 0;

    const [items, setItems] = useState(shared);
    const [unreadCount, setUnreadCount] = useState(sharedUnread);
    const [hasMore, setHasMore] = useState(false);
    const [loadingMore, setLoadingMore] = useState(false);
    const [connectedAt, setConnectedAt] = useState(null);

    /* المراجع تمنع إغلاق stale closures على state قديم */
    const knownIds = useRef(new Set(shared.map(n => n.id)));
    const unreadRef = useRef(sharedUnread);
    const itemsRef = useRef(shared);
    const toastCb = useRef(onNewNotification);
    toastCb.current = onNewNotification;

    /* مزامنة initial props مع الحالة (تحدث مرة عند أول تحميل) */
    useEffect(() => {
        setItems(shared);
        itemsRef.current = shared;
        knownIds.current = new Set(shared.map(n => n.id));
    }, [props.notifications]);

    useEffect(() => { setUnreadCount(sharedUnread); }, [props.notificationsUnreadCount]);

    /* ★ إعادة حساب الأوقات النسبية محليًا كل 60 ثانية — بلا طلب شبكة */
    useEffect(() => {
        const t = setInterval(() => {
            setItems(prev => prev.map(n => n.created_at_iso ? { ...n, created_at: relativeFromIso(n.created_at_iso) } : n));
        }, 60000);
        return () => clearInterval(t);
    }, []);

    /* ★ معالج موحّد لكل استجابة (شكلين قديم/جديد) */
    const ingest = useCallback((payload) => {
        const list = Array.isArray(payload) ? payload : (payload?.notifications ?? []);
        const serverUnread = Array.isArray(payload) ? list.filter(n => !n.read_at).length : (payload?.unread_count ?? 0);

        const listIds = new Set(list.map(n => n.id));

        /* كشف الجديد = موجود في الاستجابة وليس في المعروف — بغض النظر عن حالته المقروءة */
        const fresh = list.filter(n => !knownIds.current.has(n.id));
        if (fresh.length > 0) {
            fresh.forEach(n => toastCb.current?.(n));
        }

        list.forEach(n => knownIds.current.add(n.id));
        setItems(list);
        itemsRef.current = list;
        setUnreadCount(serverUnread);
        unreadRef.current = serverUnread;
        setHasMore(list.length >= PAGE_SIZE);
    }, []);

    /* ★ البولينغ التكيّفي مع إيقاف عند إخفاء التبويبة */
    useEffect(() => {
        let stopped = false;
        let timer = null;

        const tick = async () => {
            if (stopped || document.hidden) { schedule(); return; }
            try {
                const res = await fetch(route('notifications.index', { limit: PAGE_SIZE }), {
                    headers: { 'X-Requested-With': 'XMLHttpRequest', 'Accept': 'application/json' },
                    credentials: 'same-origin',
                });
                if (res.ok) ingest(await res.json());
                setConnectedAt(new Date().toISOString());
            } catch { /* شبكة مقطوعة — سيُعاد في الدورة القادمة */ }
            schedule();
        };

        const schedule = () => {
            if (stopped) return;
            /* تكيّف: 10 ثوانٍ عند وجود غير مقروء، 30 ثانية هدوءًا */
            const interval = unreadRef.current > 0 ? 10_000 : 30_000;
            timer = setTimeout(tick, interval);
        };

        const onVisible = () => { if (!document.hidden) { clearTimeout(timer); tick(); } };
        document.addEventListener('visibilitychange', onVisible);
        timer = setTimeout(tick, 5_000); // أول تحقق بعد 5 ث من التحميل

        return () => {
            stopped = true;
            clearTimeout(timer);
            document.removeEventListener('visibilitychange', onVisible);
        };
    }, []);

    /* ★ تحميل المزيد — يضيف العناصر غير الموجودة فقط */
    const loadMore = useCallback(async () => {
        if (loadingMore || !hasMore) return;
        setLoadingMore(true);
        try {
            const offset = itemsRef.current.length;
            const res = await fetch(route('notifications.index', { limit: 50 }), {
                headers: { 'X-Requested-With': 'XMLHttpRequest', 'Accept': 'application/json' },
                credentials: 'same-origin',
            });
            if (res.ok) {
                const payload = await res.json();
                const list = Array.isArray(payload) ? payload : (payload?.notifications ?? []);
                const merged = [...itemsRef.current];
                list.forEach(n => { if (!merged.some(m => m.id === n.id)) merged.push(n); });
                merged.forEach(n => knownIds.current.add(n.id));
                setItems(merged);
                itemsRef.current = merged;
                setHasMore(list.length >= 50);
            }
        } catch { /* ignore */ }
        setLoadingMore(false);
    }, [loadingMore, hasMore]);

    /* ★ تعليم واحد كمقروء (تفاؤلي + مزامنة refs + إصلاح عند الفشل) */
    const markOneRead = useCallback(async (id) => {
        const prev = itemsRef.current;
        const prevUnread = unreadRef.current;

        const next = prev.map(n => n.id === id ? { ...n, read_at: n.read_at ?? new Date().toISOString() } : n);
        itemsRef.current = next;
        setItems(next);
        unreadRef.current = Math.max(0, prevUnread - 1);
        setUnreadCount(unreadRef.current);
        try {
            const res = await fetch(route('notifications.readOne', id), {
                method: 'POST',
                headers: { 'X-Requested-With': 'XMLHttpRequest', 'Accept': 'application/json' },
                credentials: 'same-origin',
            });
            if (!res.ok) throw new Error();
        } catch {
            itemsRef.current = prev;
            setItems(prev);
            unreadRef.current = prevUnread;
            setUnreadCount(prevUnread); // rollback
        }
    }, []);

    /* ★ قراءة الكل — تفاؤلي + مزامنة refs + إغلاق نافذة السباق مع البولينغ */
    const markAllRead = useCallback(async () => {
        const prev = itemsRef.current;
        const prevUnread = unreadRef.current;

        const next = prev.map(n => ({ ...n, read_at: n.read_at ?? new Date().toISOString() }));
        itemsRef.current = next;
        setItems(next);
        unreadRef.current = 0;
        setUnreadCount(0);
        try {
            const res = await fetch(route('notifications.readAll'), {
                method: 'POST',
                headers: { 'X-Requested-With': 'XMLHttpRequest', 'Accept': 'application/json' },
                credentials: 'same-origin',
            });
            if (!res.ok) throw new Error();
            /* قد يصل بولينغ بين التحديث التفاؤلي وتأكيد الخادم فيعيد الحالة
               القديمة من عنده — نعيد تثبيت القراءة بعد التأكيد مباشرة */
            const confirmed = itemsRef.current.map(n => ({ ...n, read_at: n.read_at ?? new Date().toISOString() }));
            itemsRef.current = confirmed;
            setItems(confirmed);
            unreadRef.current = 0;
            setUnreadCount(0);
        } catch {
            itemsRef.current = prev;
            setItems(prev);
            unreadRef.current = prevUnread;
            setUnreadCount(prevUnread);
        }
    }, []);

    const unreadItems = useMemo(() => items.filter(n => !n.read_at), [items]);

    return {
        items, unreadCount, unreadItems, hasMore, loadingMore, connectedAt,
        loadMore, markOneRead, markAllRead,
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
