import { useEffect, useRef } from 'react';

/**
 * ★ useFocusTrap — حصر التركز داخل نافذة يدوية + إعادته عند الإغلاق.
 *
 * لماذا: النوافذ المبنية بلا مكتبة (fixed inset-0 يدويًا) لا تحصر
 * التركز — Tab يهرب إلى الصفحة الخلفية، وقارئ الشاشة يقرأ ما خلف
 * النافذة، وعند الإغلاق يفقد التركيز إلى بداية الصفحة. Modal.jsx
 * (headlessui) يفعل هذا كله تلقائيًا؛ هذا الهوك يجلب نفس العقد
 * للنوافذ اليدوية:
 *
 *  - عند الفتح: تركز العنصر الأول القابل للتركيز (أو الحاوية)
 *  - أثناء العرض: Tab/Shift+Tab يدوران داخل النافذة فقط
 *  - عند الإغلاق: التركيز يعود للعنصر الذي فتح النافذة
 *
 * الاستعمال:
 *   const { ref, restoreFocus } = useFocusTrap(open);
 *   <div ref={ref} role="dialog" aria-modal="true" ...>
 *   (اختياري) <button onClick={() => { restoreFocus(); setOpen(false); }}>
 */
export default function useFocusTrap(open) {
    const ref = useRef(null);
    const openerRef = useRef(null);

    useEffect(() => {
        if (!open) return undefined;

        /* من فتح النافذة — نعيده إليه عند الإغلاق */
        const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        openerRef.current = opener;

        const container = ref.current;
        if (!container) return undefined;

    /* تركز أولي: العنصر الأول القابل للتركيز أو الحاوية نفسها */
    const focusables = () => Array.from(
        container.querySelectorAll(
            'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        )
    ).filter((el) => el.offsetParent !== null || el === document.activeElement);

        const first = focusables()[0];
        if (first) first.focus();
        else {
            container.setAttribute('tabindex', '-1');
            container.focus();
        }

        /* دورة Tab داخل الحدود — آخر↔أول */
        const onKey = (e) => {
            if (e.key !== 'Tab') return;
            const items = focusables();
            if (items.length === 0) return;

            const firstEl = items[0];
            const lastEl = items[items.length - 1];

            if (e.shiftKey && document.activeElement === firstEl) {
                e.preventDefault();
                lastEl.focus();
            } else if (!e.shiftKey && document.activeElement === lastEl) {
                e.preventDefault();
                firstEl.focus();
            }
        };

        container.addEventListener('keydown', onKey);
        return () => {
            container.removeEventListener('keydown', onKey);
        };
    }, [open]);

    /* استدعاؤه عند إغلاق النافذة ليعود التركيز لفاتحها */
    const restoreFocus = () => {
        if (openerRef.current && document.contains(openerRef.current)) {
            openerRef.current.focus();
        }
        openerRef.current = null;
    };

    return { ref, restoreFocus };
}
