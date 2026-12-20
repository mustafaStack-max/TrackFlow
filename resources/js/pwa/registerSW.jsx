// resources/js/pwa/registerSW.jsx — تسجيل Service Worker يدوي (injectRegister: false)
/*
 * ★ قشرة PWA — الطبقة 1 من الخطة (الفصل 4).
 *
 * لماذا التسجيل اليدوي لا الآلي: vite-plugin-pwa بـ registerType: 'prompt'
 * يولّد SW يخدم الأصول المبنية من Cache Storage (precache) فيفتح التطبيق
 * فورًا حتى بلا شبكة — لكن القرار السياسي (متى يفعّل المستخدم نسخة جديدة)
 * يبقى بيد الواجهة: زر «تحديث متوفر» عند onNeedRefresh، لا فرض صامت.
 * لهذا injectRegister: false ونسجّل يدويًا مع draghandle للأحداث.
 */
import { registerSW } from 'virtual:pwa-register';

const CLEAN_STATE = 'clean';   // لا إصدار جديد ينتظر
const NEEDS_REFRESH = 'need';  // إصدار جديد جاهز — انتظر موافقة المستخدم

let offlineReadyResolve = null;
export const swState = { offlineReady: false };

export function registerServiceWorker({ onNeedRefresh, onOfflineReady } = {}) {
    if (!('serviceWorker' in navigator)) return null;

    return registerSW({
        immediate: true,
        onNeedRefresh() {
            if (onNeedRefresh) onNeedRefresh(NEEDS_REFRESH);
        },
        onOfflineReady() {
            swState.offlineReady = true;
            if (onOfflineReady) onOfflineReady(CLEAN_STATE);
            if (offlineReadyResolve) offlineReadyResolve(true);
        },
        onRegisteredSW(_url, registration) {
            /* فحص تحديثات عند عودة النافذة للواجهة (visibilitychange)
               لا صامتًا فقط — خطة المرحلة 4: «إشعار يتوفر تحديث». */
            document.addEventListener('visibilitychange', () => {
                if (document.visibilityState === 'visible' && registration) {
                    registration.update().catch(() => {});
                }
            });
        },
    });
}

export function whenOfflineReady() {
    if (swState.offlineReady) return Promise.resolve(true);
    return new Promise((resolve) => { offlineReadyResolve = resolve; });
}

export const SW_STATES = { CLEAN_STATE, NEEDS_REFRESH };
