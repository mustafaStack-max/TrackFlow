import { useCallback, useSyncExternalStore } from 'react';

export const PRIVACY_KEY = 'tf:privacy:hideAmounts';

/* ─────────────────────────────────────────────────────────
   ★ متجر عام لإخفاء المبالغ/الأرصدة عبر كامل التطبيق.
   قيمة واحدة مشتركة: true = يظهر *****، false = تظهر الأرقام.
   أي مكوّن يبدّلها ينعكس فورًا على كل المواضع (Dashboard،
   Sidebar، …) بلا إعادة تحميل الصفحة.
   ───────────────────────────────────────────────────────── */

let state = read();
const listeners = new Set();

function read() {
    try {
        const raw = localStorage.getItem(PRIVACY_KEY);
        /* الافتراضي: مخفي — الأرصدة لا تظهر إلا بضغطة عين */
        return raw === null ? true : JSON.parse(raw) === true;
    } catch {
        return true;
    }
}

function persist(next) {
    try { localStorage.setItem(PRIVACY_KEY, JSON.stringify(next)); } catch { /* ignore */ }
}

export function getAmountPrivacy() {
    return state;
}

export function setAmountPrivacy(next) {
    const value = next === true;
    if (value === state) return;
    state = value;
    persist(value);
    listeners.forEach((fn) => fn());
}

export function toggleAmountPrivacy() {
    setAmountPrivacy(!state);
}

function subscribe(fn) {
    listeners.add(fn);
    /* مزامنة بين تبويبات المتصفح */
    const onStorage = (e) => {
        if (e.key === PRIVACY_KEY) { state = read(); fn(); }
    };
    window.addEventListener('storage', onStorage);
    return () => { listeners.delete(fn); window.removeEventListener('storage', onStorage); };
}

function getSnapshot() {
    return state;
}

/**
 * hidden = true يعني ***** ظاهرة (الوضع الافتراضي عند أول زيارة).
 * revealed = العكس — للأكواد التي تقرأها بشكل أوضح.
 */
export default function useAmountPrivacy() {
    const hidden = useSyncExternalStore(subscribe, getSnapshot, () => true);

    const toggle = useCallback(() => toggleAmountPrivacy(), []);

    return {
        hidden,
        revealed: !hidden,
        toggle,
        set: setAmountPrivacy,
    };
}
