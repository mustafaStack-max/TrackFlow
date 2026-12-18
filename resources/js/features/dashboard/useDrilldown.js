import { useCallback, useRef, useState } from 'react';
import { get } from '@/shared/lib/http';
import { buildDrillQuery, DRILL_KINDS } from '@/shared/lib/drilldown';

/**
 * ★ useDrilldown — حالة اللوحة الجانبية + جلب بياناتها.
 *
 * نقر أي مخطط يستدعي drill(context) — الـ hook يبني الاستعلام
 * (دالة نقية مختبرة) ويرسل النداء ويدير loading/error/فتح اللوحة.
 *
 * نداءات متسابقة: نسخة متأخرة تتجاهل رد أقدم (stale) — نفس
 * مبدأ إلغاء السباق في إشعارات useNotifications.
 */
export default function useDrilldown({ range } = {}) {
  /* context/meta كائنان فارغان دائمًا لا null:
     تفكيك `x = {}` في Drawer لا يلتقط null (الافتراضي لـ undefined فقط)
     — أول نقرة كانت تكسر الصفحة قبل وصول الرد. */
  const [state, setState] = useState({
    open: false,
    context: {},
    loading: false,
    error: false,
    meta: {},
    transactions: [],
  });

  const seqRef = useRef(0);
  const rangeRef = useRef(range);
  rangeRef.current = range;

  const close = useCallback(() => {
    setState((s) => ({ ...s, open: false }));
  }, []);

  const drill = useCallback(async (context) => {
    if (!context?.kind) return;

    const seq = ++seqRef.current;

    setState({
      open: true,
      context,
      loading: true,
      error: false,
      meta: {},
      transactions: [],
    });

    const params = buildDrillQuery(context, rangeRef.current || {});
    const qs = new URLSearchParams(
      Object.entries(params).filter(([, v]) => v != null && v !== '')
    ).toString();

    const res = await get(`/dashboard/transactions${qs ? `?${qs}` : ''}`);

    /* نداء أقدم وصل متأخرًا — نتجاهله */
    if (seq !== seqRef.current) return;

    if (!res.ok || !res.data) {
      setState((s) => ({ ...s, loading: false, error: true }));
      return;
    }

    setState((s) => ({
      ...s,
      loading: false,
      error: false,
      /* الخادم يرسل meta دائمًا، لكن لا نثق به هنا — الحدود تُمسك عند العرض */
      meta: res.data.meta ?? {},
      transactions: res.data.transactions ?? [],
    }));
  }, []);

  return { state, drill, close, kinds: DRILL_KINDS };
}
