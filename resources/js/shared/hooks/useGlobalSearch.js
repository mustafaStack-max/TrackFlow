import { useEffect, useRef, useState } from 'react';
import { get } from '@/shared/lib/http';

/**
 * ★ useGlobalSearch — البحث الفعلي خلف Ctrl+K.
 *
 * - debounce 200ms: كل ضغطة تُلغي نداءها السابق — لا نداء لكل حرف
 * - نسخة متأخرة تتجاهل ردًّا أقدم (stale) — نفس مبدأ useDrilldown
 * - أقل من حرفين = لا نداء أصلًا (الخادم يرد [] كذلك — حزام وسsuspenders)
 * - failure = قائمة فارغة + علم error، لا كسر للوحة
 */
export default function useGlobalSearch() {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);

  const seqRef = useRef(0);
  const timerRef = useRef(null);

  useEffect(() => {
    if (timerRef.current != null) clearTimeout(timerRef.current);

    const q = query.trim();
    if (q.length < 2) {
      seqRef.current += 1; /* إلغاء أي نداء معلق */
      setLoading(false);
      setError(false);
      setResults([]);
      return undefined;
    }

    setLoading(true);
    setError(false);

    timerRef.current = setTimeout(async () => {
      const seq = ++seqRef.current;

      const res = await get(`/search?q=${encodeURIComponent(q)}`);

      /* رد أقدم وصل متأخرًا — نتجاهله */
      if (seq !== seqRef.current) return;

      setLoading(false);
      if (!res.ok || !res.data) {
        setError(true);
        setResults([]);
        return;
      }

      setResults(Array.isArray(res.data.results) ? res.data.results : []);
    }, 200);

    return () => {
      if (timerRef.current != null) clearTimeout(timerRef.current);
    };
  }, [query]);

  return { query, setQuery, results, loading, error };
}
