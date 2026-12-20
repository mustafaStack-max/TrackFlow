// resources/js/pwa/PwaLayer.jsx — طبقة قشرة PWA فوق Inertia
/*
 * ★ الطبقة 1 من خطة PWA (الفصل 4) — ثلاث وظائف تُركَّب مرة واحدة في
 * app.jsx حول <App>:
 *
 * 1) تسجيل Service Worker بسياسة prompt (نسخة جديدة = زر «تحديث متوفر»
 *    لا فرض صامت — الفصل 1: لا صفحة معطوبة في منتصف الاستخدام).
 * 2) شريط «أضف إلى الشاشة الرئيسية» عند اعتراض beforeinstallprompt —
 *    إشعار التثبيت بعد أول زيارة مع شرح موجز (لا مطالبة متصفح فورية).
 * 3) شريط «أنت دون اتصال — هذه آخر حالة» يظهر عند غياب الشبكة —
 *    التصميم لا يوحي بأن البيانات محفوظة في الخادم وهي ليست كذلك بعد
 *    (الفصل 7: أيقونة الحالة لا تخدع).
 *
 * النصوص والأسلوب بلغة الواجهة الحالية (theme proxy + F.ar).
 */
import { useEffect, useState } from 'react';
import { useOnline } from '@/shared/hooks/useOnline';
import { usePwaInstall } from './usePwaInstall';
import { registerServiceWorker, whenOfflineReady } from './registerSW';
import { COLORS as C, FONT as F } from '@/shared/lib/theme';

export function PwaLayer({ children }) {
    const online = useOnline();
    const { canInstall, installed, promptInstall } = usePwaInstall();
    const [updateReady, setUpdateReady] = useState(false);
    const [updateFn, setUpdateFn] = useState(null);
    const [offlineReady, setOfflineReady] = useState(false);
    const [barVisible, setBarVisible] = useState(true);

    useEffect(() => {
        const update = registerServiceWorker({
            onNeedRefresh: () => setUpdateReady(true),
            onOfflineReady: () => setOfflineReady(true),
        });
        setUpdateFn(() => update || null);
    }, []);

    /* الشريط يظهر مرة عند كل فقدان شبكة ثم يمكن إغلاقه يدويًا —
       يعود تلقائيًا في فقدان الشبكة التالي (السلوك المطلوب: واضح
       لا مزعج). */
    useEffect(() => {
        if (!online) setBarVisible(true);
    }, [online]);

    const applyUpdate = () => {
        if (updateFn) updateFn(true); // reload الصفحة بإصدار SW الجديد
    };

    return (
        <>
            {!online && barVisible && (
                <div
                    role="status"
                    aria-live="polite"
                    className="fixed inset-x-0 top-0 z-[70] flex items-center justify-center gap-2 px-4 py-1.5 border-b"
                    style={{
                        background: `${C.gold}14`,
                        borderColor: `${C.gold}55`,
                        color: C.gold,
                    }}
                >
                    <span aria-hidden>⚡ Offline</span>
                    <span className={`${F.ar} text-[0.72rem] font-semibold`}>
                        أنت دون اتصال — هذه آخر حالة محفوظة
                    </span>
                    <button
                        type="button"
                        aria-label="إغلاق التنبيه"
                        className="ms-2 text-[0.7rem] px-1.5 border"
                        style={{ borderColor: `${C.gold}44`, color: C.gold }}
                        onClick={() => setBarVisible(false)}
                    >
                        ✕
                    </button>
                </div>
            )}

            {canInstall && !installed && (
                <div
                    className="fixed inset-x-0 bottom-0 z-[70] m-3 mx-auto max-w-md flex items-center gap-3 px-4 py-3 border shadow-lg"
                    style={{ background: C.card, borderColor: C.bHot }}
                >
                    <div className="min-w-0 flex-1">
                        <div className={`${F.head} text-[0.85rem] font-bold`} style={{ color: C.t1 }}>
                            ثبّت TrackFlow على هاتفك
                        </div>
                        <div className={`${F.ar} text-[0.68rem]`} style={{ color: C.t3 }}>
                            أيقونة على الشاشة الرئيسية، يفتح ملء الشاشة ويعمل دون اتصال — بلا متجر تطبيقات.
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={() => { promptInstall(); }}
                        className="shrink-0 px-3 py-1.5 text-[0.72rem] font-bold border"
                        style={{ borderColor: C.green, background: `${C.green}18`, color: C.green }}
                    >
                        تثبيت
                    </button>
                </div>
            )}

            {updateReady && (
                <div
                    className="fixed inset-x-0 bottom-0 z-[71] m-3 mx-auto max-w-sm flex items-center gap-3 px-4 py-2.5 border shadow-lg"
                    style={{ background: C.card, borderColor: `${C.cyan}66` }}
                >
                    <div className="min-w-0 flex-1">
                        <div className={`${F.ar} text-[0.75rem] font-bold`} style={{ color: C.cyan }}>
                            يتوفر تحديث جديد
                        </div>
                        <div className={`${F.ar} text-[0.66rem]`} style={{ color: C.t3 }}>
                            يُفعَّل عند إغلاق كل صفحات التطبيق — أو فعّله الآن.
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={applyUpdate}
                        className="shrink-0 px-3 py-1.5 text-[0.72rem] font-bold border"
                        style={{ borderColor: C.cyan, background: `${C.cyan}18`, color: C.cyan }}
                    >
                        تحديث الآن
                    </button>
                </div>
            )}

            {children}
        </>
    );
}
