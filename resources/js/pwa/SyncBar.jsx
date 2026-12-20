// resources/js/pwa/SyncBar.jsx — شريط حالة المزامنة + زر «زامن الآن»
/*
 * ★ المرحلة 2 من الخطة: كتابة أوفلاين مع شريط حالة المزامنة، والدفع
 * يدوي متعمد (زر «زامن الآن») لتشخيص السلوك قبل الأتمتة في المرحلة 3.
 *
 * عقد العرض (الفصل 7: أيقونة الحالة لا تخدع):
 *  - 0 معلق + 0 فاشل: لا شريط — كل شيء متزامن.
 *  - >0 معلق: شريط أصفر «N في انتظار المزامنة» + زر «زامن الآن».
 *  - >0 فاشل (بعد استنفاد المحاولات أو خطأ تحقق): شريط أحمر صريح.
 *  - أثناء الدفع: مؤشر «يزامن الآن...».
 */
import { useCallback, useEffect, useState } from 'react';
import { getDB, pendingCount } from '../offline/db.js';
import { flushOutbox, syncStatus, SYNC_STATUS } from '../offline/sync.js';
import { COLORS as C, FONT as F } from '@/shared/lib/theme';

export function SyncBar({ compact = false }) {
    const [pending, setPending] = useState(0);
    const [failed, setFailed] = useState(0);
    const [busy, setBusy] = useState(false);
    const [lastResult, setLastResult] = useState(null);

    const refresh = useCallback(async () => {
        try {
            const s = await syncStatus();
            setPending(s.pending);
            setFailed(s.failed);
        } catch { /* قاعدة غير مهيأة بعد (أول تشغيل) — لا شريط */ }
    }, []);

    useEffect(() => {
        const db = getDB();
        let alive = true;
        const tick = () => { if (alive) refresh(); };

        /* تحديث عند التركيب + كل 5 ثوانٍ + عند عودة الشبكة */
        tick();
        const interval = setInterval(tick, 5000);
        const onOnline = () => tick();
        window.addEventListener('online', onOnline);

        /* استماع مباشر على الطابور — أي كتابة أوفلاين تُحدّث الشريط فورًا */
        db.on('outbox', tick);

        return () => {
            alive = false;
            clearInterval(interval);
            window.removeEventListener('online', onOnline);
            db.off('outbox', tick);
        };
    }, [refresh]);

    const doSync = useCallback(async () => {
        if (busy) return;
        setBusy(true);
        try {
            const res = await flushOutbox();
            setLastResult(res);
            await refresh();
        } finally {
            setBusy(false);
        }
    }, [busy, refresh]);

    if (pending === 0 && failed === 0 && !busy) {
        /* هادئ تمامًا — لا عنصر إذا لا يوجد شيء يستحق الانتباه */
        return null;
    }

    const mode = failed > 0 ? 'error' : busy ? SYNC_STATUS.syncing : 'warn';
    const palette = {
        warn: { fg: C.gold, bg: `${C.gold}12`, border: `${C.gold}55` },
        error: { fg: C.red, bg: `${C.red}12`, border: `${C.red}55` },
        syncing: { fg: C.cyan, bg: `${C.cyan}12`, border: `${C.cyan}44` },
    }[mode];

    return (
        <div
            role="status"
            aria-live="polite"
            className={`${compact ? 'text-[0.68rem]' : 'text-[0.72rem]'} flex items-center gap-2.5 px-3 py-2 border`}
            style={{ color: palette.fg, background: palette.bg, borderColor: palette.border }}
        >
            <span aria-hidden>{mode === 'error' ? '⚠' : '⟳'}</span>

            {mode === SYNC_STATUS.syncing && (
                <span className={`${F.ar} font-semibold`}>يزامن الآن…</span>
            )}

            {mode !== SYNC_STATUS.syncing && (
                <span className={`${F.ar} font-semibold`}>
                    {failed > 0
                        ? `${failed} عملية فشل إرسالها — تحقق من الاتصال ثم أعد المحاولة`
                        : `${pending} ${pending === 1 ? 'عملية في انتظار المزامنة' : 'عمليات في انتظار المزامنة'}`}
                </span>
            )}

            <button
                type="button"
                onClick={doSync}
                disabled={busy || pending === 0}
                className="ms-auto shrink-0 px-2.5 py-1 text-[0.7rem] font-bold border disabled:opacity-40"
                style={{ borderColor: palette.fg, color: palette.fg }}
            >
                زامن الآن
            </button>

            {lastResult && lastResult.failed > 0 && (
                <span className={`${F.ar} text-[0.62rem] opacity-70`}>
                    (فشل {lastResult.failed} في آخر دفعة)
                </span>
            )}
        </div>
    );
}

export default SyncBar;
