// resources/js/shared/hooks/useOnline.js — حالة الشبكة للشريط «أنت دون اتصال»
/*
 * ★ الفصل 1 من خطة PWA: عند غياب الشبكة تظهر لفتة صريحة «أنت دون اتصال —
 * هذه آخر حالة» — التصميم لا يوحي بأن كل شيء محفوظ في الخادم وهو ليس كذلك
 * (الفصل 7: أيقونة الحالة لا تخدع). تحديث لحظي عبر navigator.onLine +
 * أحداث online/offline، لا استطلاع.
 */
import { useEffect, useState } from 'react';

export function useOnline() {
    const [online, setOnline] = useState(() =>
        typeof navigator !== 'undefined' ? navigator.onLine : true,
    );

    useEffect(() => {
        const up = () => setOnline(true);
        const down = () => setOnline(false);
        window.addEventListener('online', up);
        window.addEventListener('offline', down);
        return () => {
            window.removeEventListener('online', up);
            window.removeEventListener('offline', down);
        };
    }, []);

    return online;
}
