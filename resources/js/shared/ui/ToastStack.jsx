import { AnimatePresence, motion } from 'framer-motion';
import { useEffect } from 'react';
import { COLORS as C, FONT as F } from '@/shared/lib/theme';

/**
 * ★ ToastStack — إشعارات لحظية تنزلق من الزاوية عند وصول الجديد.
 * يدرك الألوان من عقد الإشعار (red/amber/green) + يعرض شريط النسبة للميزانيات.
 */
export function Toast({ n, onClose }) {
    useEffect(() => {
        const t = setTimeout(onClose, 6000);
        return () => clearTimeout(t);
    }, [n.id, onClose]);

    const palette = {
        red:    { accent: C.red,  bg: `${C.red}14`,  border: `${C.red}55` },
        amber:  { accent: C.amber, bg: `${C.amber}14`, border: `${C.amber}55` },
        green:  { accent: C.green, bg: `${C.green}14`, border: `${C.green}55` },
    }[n.color] ?? { accent: C.green, bg: `${C.green}14`, border: `${C.green}55` };

    const pct = typeof n.pct === 'number' ? Math.min(100, Math.max(0, n.pct)) : null;
    const pctColor = pct >= 100 ? C.red : pct >= 80 ? C.amber : C.green;

    return (
        <motion.div
            dir="rtl"
            initial={{ x: 40, opacity: 0, scale: 0.95 }}
            animate={{ x: 0, opacity: 1, scale: 1 }}
            exit={{ x: 40, opacity: 0, scale: 0.9 }}
            transition={{ type: 'spring', stiffness: 380, damping: 28 }}
            className="pointer-events-auto w-[340px] overflow-hidden rounded-lg border shadow-2xl"
            style={{ background: C.card, borderColor: palette.border }}
            role="alert"
        >
            <div className="flex items-start gap-2.5 p-3" style={{ background: palette.bg }}>
                <span className="mt-0.5 shrink-0" style={{ color: palette.accent }}>
                    <IcoBudget width="17" height="17" />
                </span>
                <div className="min-w-0 flex-1">
                    <div className={`${F.ar} text-[0.78rem] font-bold leading-5`} style={{ color: C.t1 }}>
                        {n.title || n.message}
                    </div>
                    <div className={`${F.ar} mt-0.5 text-[0.7rem] leading-5`} style={{ color: C.t3 }}>
                        {n.body || ''}
                    </div>

                    {/* شريط النسبة للميزانيات */}
                    {pct !== null && (
                        <div className="mt-2 flex items-center gap-2">
                            <div className="h-1.5 flex-1 overflow-hidden rounded-full" style={{ background: `${C.void}cc` }}>
                                <motion.div
                                    initial={{ width: 0 }}
                                    animate={{ width: `${pct}%` }}
                                    transition={{ duration: 0.8, ease: 'easeOut' }}
                                    className="h-full rounded-full"
                                    style={{ background: pctColor, boxShadow: `0 0 12px ${pctColor}88` }}
                                />
                            </div>
                            <span className={`${F.mono} text-[0.6rem]`} style={{ color: pctColor }}>
                                {Math.round(pct)}%
                            </span>
                        </div>
                    )}
                </div>
                <button type="button" onClick={onClose} aria-label="إغلاق"
                    className="shrink-0 rounded p-1 transition-colors hover:bg-white/10" style={{ color: C.t4 }}>
                    <IcoX width="12" height="12" />
                </button>
            </div>
        </motion.div>
    );
}

export default function ToastStack({ toasts, dismiss }) {
    return (
        <div className="pointer-events-none fixed bottom-4 left-4 z-[400] flex flex-col-reverse gap-2">
            <AnimatePresence>
                {toasts.map(n => <Toast key={n.id} n={n} onClose={() => dismiss(n.id)} />)}
            </AnimatePresence>
        </div>
    );
}

/* أيقونات داخلية — نفس نمط أيقونات المشروع */
const IcoBudget = ({ width, height, ...p }) => (
    <svg width={width} height={height} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" {...p}>
        <rect x="2.5" y="5" width="15" height="11" rx="2" />
        <path d="M2.5 9h15M6.5 12.5h4" strokeLinecap="round" />
    </svg>
);
const IcoX = ({ width, height, ...p }) => (
    <svg width={width} height={height} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" {...p}>
        <path d="M5 5l10 10M15 5L5 15" strokeLinecap="round" />
    </svg>
);
