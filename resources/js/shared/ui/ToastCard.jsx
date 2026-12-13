import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import { usePage } from '@inertiajs/react';
import { COLORS as C, FONT as F } from '@/shared/lib/theme';

/**
 * ★ ToastCard — بطاقة إشعار موحّدة لكل عمليات الموقع (نجاح/خطأ/تنبيه/معلومة).
 * متناسقة مع ثيم TrackFlow: نفس بطاقات ToastStack، ألوان الثيم، خطوط الموقع، RTL.
 *
 * type: 'success' | 'error' | 'warning' | 'info'
 */
export const TOAST_TYPES = {
    success: { label: 'تم بنجاح', color: C.green, icon: 'check' },
    error:   { label: 'خطأ',      color: C.red,   icon: 'x' },
    warning: { label: 'تنبيه',    color: C.amber, icon: 'warn' },
    info:    { label: 'معلومة',   color: C.cyan,  icon: 'info' },
};

const IcoCheck = ({ width, height, ...p }) => (
    <svg width={width} height={height} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.9" {...p}>
        <path d="M6 10l2.5 2.5L14 7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
);
const IcoX = ({ width, height, ...p }) => (
    <svg width={width} height={height} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.9" {...p}>
        <path d="M5 5l10 10M15 5L5 15" strokeLinecap="round" />
    </svg>
);
const IcoWarn = ({ width, height, ...p }) => (
    <svg width={width} height={height} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" {...p}>
        <path d="M10 2.5l7.5 13H2.5L10 2.5z" strokeLinejoin="round" />
        <path d="M10 8.5v3M10 14.2v.3" strokeLinecap="round" />
    </svg>
);
const IcoInfo = ({ width, height, ...p }) => (
    <svg width={width} height={height} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" {...p}>
        <circle cx="10" cy="10" r="7.2" />
        <path d="M10 9v5M10 6.2v.3" strokeLinecap="round" />
    </svg>
);
const IcoClose = ({ width, height, ...p }) => (
    <svg width={width} height={height} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" {...p}>
        <path d="M5 5l10 10M15 5L5 15" strokeLinecap="round" />
    </svg>
);

const TOAST_ICONS = { check: IcoCheck, x: IcoX, warn: IcoWarn, info: IcoInfo };

export default function ToastCard({ toast, onClose }) {
    useEffect(() => {
        if (!toast) return undefined;
        const t = setTimeout(() => onClose?.(), toast.duration ?? 4200);
        return () => clearTimeout(t);
    }, [toast?.id, onClose]);

    if (!toast) return null;

    const spec = TOAST_TYPES[toast.type] ?? TOAST_TYPES.success;
    const Icon = TOAST_ICONS[spec.icon];
    const accent = toast.color || spec.color;

    return (
        <motion.div
            dir="rtl"
            initial={{ y: 24, opacity: 0, scale: 0.96 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: 12, opacity: 0, scale: 0.97 }}
            transition={{ type: 'spring', stiffness: 380, damping: 28 }}
            className="pointer-events-auto w-[340px] overflow-hidden rounded-lg border shadow-2xl"
            style={{ background: C.card, borderColor: `${accent}55` }}
            role="status"
            aria-live="polite"
        >
            <div className="flex items-start gap-2.5 p-3" style={{ background: `${accent}14` }}>
                {/* شارة أيقونة دائرية — بأسلوب أيقونات الموقع */}
                <span
                    className="mt-0.5 flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-md border"
                    style={{ color: accent, borderColor: `${accent}44`, background: `${accent}0f` }}
                >
                    <Icon width="15" height="15" />
                </span>

                <div className="min-w-0 flex-1">
                    <div className={`${F.head} text-[0.68rem] font-bold uppercase tracking-[2px]`} style={{ color: accent }}>
                        {spec.label}
                    </div>
                    <div className={`${F.ar} mt-0.5 text-[0.78rem] font-semibold leading-6 break-words`} style={{ color: C.t1 }}>
                        {toast.message}
                    </div>
                </div>

                <button type="button" onClick={onClose} aria-label="إغلاق"
                    className="shrink-0 rounded p-1 transition-colors hover:bg-white/10" style={{ color: C.t4 }}>
                    <IcoClose width="12" height="12" />
                </button>
            </div>

            {/* شريط تقدم العمر — يفرغ طوال مدة العرض */}
            <motion.div
                initial={{ width: '100%' }}
                animate={{ width: '0%' }}
                transition={{ duration: (toast.duration ?? 4200) / 1000, ease: 'linear' }}
                className="h-[2px]"
                style={{ background: accent, boxShadow: `0 0 8px ${accent}88` }}
            />
        </motion.div>
    );
}

/**
 * تسميات عربية لرموز status التي يمررها Laravel (Auth) —
 * تصل كرموز تقنية إنجليزية فيجب ألا تظهر للمستخدم كما هي.
 */
const STATUS_LABELS = {
    'verification-link-sent': 'تم إرسال رابط التحقق إلى بريدك الإلكتروني.',
    'verification-link-sent-by-test': 'تم إرسال رابط التحقق.',
    'reset-link-sent': 'تم إرسال رابط إعادة تعيين كلمة المرور إلى بريدك.',
    'password-reset': 'تم إعادة تعيين كلمة المرور. يمكنك تسجيل الدخول الآن.',
    'link-sent': 'تم إرسال الرابط بنجاح.',
};

/**
 * ★ FlashToast — يقرأ flash الموحّد (props.flash) ويعرضه كـ ToastCard.
 * يُركَّب مرة واحدة في AuthenticatedLayout فيعمل على كل صفحات الموقع.
 *
 * ملاحظة: props.flash يبقى في props حتى التنقل التالي — لذا ندير
 * حالة dismissed محليًا حتى يعمل زر الإغلاق اليدوي.
 */
export function FlashToast() {
    const flash = usePage().props.flash;
    const [dismissed, setDismissed] = useState(false);
    const lastKeyRef = useRef(null);

    /* ترجمة رموز status التقنية إلى نصوص عربية واضحة */
    const message = flash?.message
        ? (STATUS_LABELS[flash.message] ?? flash.message)
        : null;

    /* رسالة جديدة مختلفة → إعادة ظهور البطاقة */
    const key = message ? `${flash.type}:${message}` : null;
    useEffect(() => {
        if (key !== null && key !== lastKeyRef.current) {
            lastKeyRef.current = key;
            setDismissed(false);
        }
    }, [key]);

    if (!message || dismissed) {
        return null;
    }

    return (
        <AnimatePresence>
            <ToastCard
                key={key}
                toast={{
                    id: key,
                    type: flash.type ?? 'success',
                    message,
                    duration: flash.type === 'error' ? 6000 : 4200,
                }}
                onClose={() => setDismissed(true)}
            />
        </AnimatePresence>
    );
}
