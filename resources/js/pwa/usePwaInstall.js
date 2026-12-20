// resources/js/pwa/usePwaInstall.js — hook التثبيت «أضف إلى الشاشة الرئيسية»
/*
 * ★ يلتقط beforeinstallprompt (كروم/أندرويد) ويعرض خيار التثبيت داخل
 * التطبيق نفسه — لا مطالبة متصفح مزعجة عند أول زيارة (الفصل 1: إشعار
 * التثبيت بعد أول زيارة بشرح موجز). المتصفحات الداعمة فقط؛ السقوط الآمن
 * تعليمات يدوية (السطر التالي في الشاشة).
 */
import { useCallback, useEffect, useState } from 'react';

export function usePwaInstall() {
    const [deferredPrompt, setDeferredPrompt] = useState(null);
    const [installed, setInstalled] = useState(false);

    useEffect(() => {
        if (typeof window === 'undefined' || !window.matchMedia) return undefined;

        setInstalled(window.matchMedia('(display-mode: standalone)').matches
            || window.navigator.standalone === true);

        const onPrompt = (e) => {
            e.preventDefault(); // نمسكها: ندعوها بقرار المستخدم لا تلقائيًا
            setDeferredPrompt(e);
        };
        const onInstalled = () => {
            setInstalled(true);
            setDeferredPrompt(null);
        };

        window.addEventListener('beforeinstallprompt', onPrompt);
        window.addEventListener('appinstalled', onInstalled);
        return () => {
            window.removeEventListener('beforeinstallprompt', onPrompt);
            window.removeEventListener('appinstalled', onInstalled);
        };
    }, []);

    const promptInstall = useCallback(async () => {
        if (!deferredPrompt) return 'unavailable';
        deferredPrompt.prompt();
        const { outcome } = await deferredPrompt.userChoice;
        setDeferredPrompt(null);
        return outcome; // 'accepted' | 'dismissed'
    }, [deferredPrompt]);

    return { canInstall: !!deferredPrompt && !installed, installed, promptInstall };
}
