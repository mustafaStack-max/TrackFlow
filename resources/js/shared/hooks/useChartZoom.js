import { useCallback, useMemo, useRef, useState } from 'react';
import {
  clampWindow,
  computeYDomain,
  isFullWindow,
  zoomXWindow,
  zoomYDomain,
} from '@/shared/lib/analytics/zoom';

/**
 * ★ تكبير محاور المخطط — حالة موحّدة لكل مخططات الداشبورد.
 *
 * X — نافذة فترات [start, end) قابلة للتوسيع/التضييق:
 *    • عجلة/قرص لوحة اللمس فوق الرسم → زوم X (تثبيت نقطة المؤشر)
 *    • أزرار +/− → للجوال (بلا عجلة) حول مركز النافذة
 * Y — مجال [min,max] اختياري:
 *    • Shift + عجلة → زوم Y
 *    • الخروج يرجع Y إلى auto (النطاق الطبيعي للبيانات)
 *
 * الزوم X يعيد حساب مجال Y تلقائيًا من النقاط المرئية — كي يتناسب
 * الرسم مع كل نافذة بدل تركيز كل القيم في شريط مسطح بأعلى.
 */
export default function useChartZoom({
  total = 0,
  yKeys = ['income', 'expense', 'net'],
  onZoomInX,
}) {
  const [xWindow, setXWindow] = useState(null); // null = كامل
  const [yDomain, setYDomain] = useState(null); // null = auto

  const totalRef = useRef(total);
  totalRef.current = total;

  /* نافذة X فعّالة — قصّ دائم للطول الحالي (بيانات تتغير مع الفترة) */
  const window = useMemo(() => {
    if (!total) return { start: 0, end: 0 };
    if (!xWindow || isFullWindow(xWindow, total)) return null;
    return clampWindow(xWindow.start, xWindow.end, total);
  }, [xWindow, total]);

  /* زوم X يدويّ → Y يُحتسب من النقاط المرئية فقط */
  const autoY = useMemo(
    () => computeYDomain(null, yKeys), // placeholder — يُستبدل بالمرئي في المخطط
    [yKeys]
  );

  const zoomInX = useCallback(
    (anchorAt = 0.5) =>
      setXWindow((prev) =>
        zoomXWindow(prev ?? { start: 0, end: totalRef.current }, totalRef.current, 1, anchorAt)
      ),
    []
  );

  const zoomOutX = useCallback(
    (anchorAt = 0.5) =>
      setXWindow((prev) => {
        const next = zoomXWindow(prev ?? { start: 0, end: totalRef.current }, totalRef.current, -1, anchorAt);
        /* وصلنا للحد الأقصى → إلغاء حالة الزوم كليًا (كامل البيانات) */
        return isFullWindow(next, totalRef.current) ? null : next;
      }),
    []
  );

  const zoomInY = useCallback(
    () => setYDomain((prev) => zoomYDomain(prev, 1, null)),
    []
  );

  const zoomOutY = useCallback(() => setYDomain(null), []);

  const reset = useCallback(() => {
    setXWindow(null);
    setYDomain(null);
  }, []);

  /* العجلة فوق الرسم: الاتجاه يحدد المحور (Shift = Y) والمعنى (deltaY) */
  const handleWheel = useCallback(
    (event) => {
      const e = event?.nativeEvent ?? event;
      if (!e) return;

      /* قرص لوحة اللمس أيضًا يصل كـ wheel — نفس المسار */
      const deltaY = e.deltaY;
      if (!deltaY) return;

      /* مستعرض الشفاه/عجلة الصفحة العادية تُترك للمتصفح إلا فوق الرسم — هنا الزوم للمخطط */
      const into = deltaY < 0 ? 1 : -1; // عجلة للأعلى = تكبير

      if (e.shiftKey) {
        if (into > 0) zoomInY();
        else zoomOutY();
      } else {
        if (into > 0) zoomInX(0.5);
        else zoomOutX(0.5);
      }
    },
    [zoomInX, zoomOutX, zoomInY, zoomOutY]
  );

  return {
    window,
    xWindow,
    yDomain,
    autoY,
    isZoomed: Boolean(window) || Boolean(yDomain),
    zoomInX,
    zoomOutX,
    zoomInY,
    zoomOutY,
    reset,
    handleWheel,
  };
}
