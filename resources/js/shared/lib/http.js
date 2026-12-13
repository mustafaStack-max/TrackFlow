/**
 * ★ http — طبقة الشبكة الموحّدة لكل نداءات TrackFlow غير-الـ Inertia.
 *
 * لماذا وُجدت: كانت نداءات "تعليم المقروء" تُرسل بـ fetch عاري بلا ترويسة CSRF،
 * فيردّها Laravel بـ 419 صامتًا، ويتراجع التحديث التفاؤلي — سبب عودة الإشعارات
 * "غير مقروءة" إلى الأبد. كل طلبات POST/PUT/PATCH/DELETE تمرّ هنا إجباريًا.
 *
 * - CSRF يُلتقط تلقائيًا من <meta name="csrf-token"> أو كوكي XSRF-TOKEN
 * - يتبع كوكيات الجلسة (credentials: same-origin) ويرسل Accept: application/json
 * - يعيد Promise موحّد الشكل: { ok, status, data }
 *   فشل الشبكة أو 419/5xx يقع في catch — والنداء يعيد كائنًا صريحًا دائمًا.
 */

const BASE_HEADERS = {
    'X-Requested-With': 'XMLHttpRequest',
    'Accept': 'application/json',
};

/** يلتقط التوكن من أي مصدر متاح — كوكي أولًا (أدق مع الجلسات) ثم <meta>. */
export function csrfToken() {
    if (typeof document === 'undefined') return '';

    const cookie = document.cookie
        .split('; ')
        .find(row => row.startsWith('XSRF-TOKEN='));
    if (cookie) {
        try {
            /* الكوكي مُشفّر URL — XSRF-TOKEN يحتاج decode قبل الاستخدام */
            return decodeURIComponent(cookie.split('=').slice(1).join('='));
        } catch { /* كوكي معطوب — نسقط إلى meta */ }
    }

    const meta = document.querySelector('meta[name="csrf-token"]');
    return meta ? meta.getAttribute('content') : '';
}

/** هل الترويسات قابلة للإرسال الآن (لدينا توكن أو الطلب آمن GET). */
function buildHeaders(extra) {
    const headers = { ...BASE_HEADERS, ...extra };
    const token = csrfToken();
    if (token) headers['X-XSRF-TOKEN'] = token;
    return headers;
}

/**
 * request(url, { method, body, headers })
 * يعيد { ok, status, data } — لا يرمي استثناء أبدًا؛ الفشل = ok:false.
 */
export async function request(url, { method = 'GET', body, headers } = {}) {
    try {
        const res = await fetch(url, {
            method,
            credentials: 'same-origin',
            headers: buildHeaders(headers),
            body: body !== undefined ? JSON.stringify(body) : undefined,
        });

        let data = null;
        const type = res.headers.get('content-type') ?? '';
        if (type.includes('json')) {
            data = await res.json().catch(() => null);
        }

        return { ok: res.ok, status: res.status, data };
    } catch (err) {
        /* شبكة مقطوعة/DNS/إجهاض — نُعيد شكلًا موحدًا بدل الرمي */
        return { ok: false, status: 0, data: null, error: err };
    }
}

export const get = (url, opts) => request(url, { ...opts, method: 'GET' });
export const post = (url, body, opts) => request(url, { ...opts, method: 'POST', body: body ?? {} });
