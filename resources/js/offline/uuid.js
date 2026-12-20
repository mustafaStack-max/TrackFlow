// resources/js/offline/uuid.js — توليد uuid في العميل بلا اعتماد خارجي
/*
 * ★ الخطة (الفصل 2): كل كيان يولّد uuid يدويًا قبل أي اتصال — نفس
 * صيغة Str::uuid في الخادم (RFC 4122 v4). crypto.randomUUID متوفر في
 * كل سياقات كروم الحديثة؛ البديل crypto.getRandomValues يدويًا
 * للمتصفحات القديمة (نفس خوارزمية v4).
 */
const HEX = '0123456789abcdef';

export function v4() {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
        return crypto.randomUUID();
    }
    const bytes = new Uint8Array(16);
    (typeof crypto !== 'undefined' ? crypto : { getRandomValues: () => bytes })
        .getRandomValues(bytes);
    bytes[6] = (bytes[6] & 0x0f) | 0x40; // version 4
    bytes[8] = (bytes[8] & 0x3f) | 0x80; // variant 10xx
    let out = '';
    for (let i = 0; i < 16; i++) {
        if (i === 4 || i === 6 || i === 8 || i === 10) out += '-';
        out += HEX[bytes[i] >> 4] + HEX[bytes[i] & 0xf];
    }
    return out;
}

/* إصدار قابل للحقن في اختبارات node --test (لا crypto.randomUUID في node؟
   node 19+ يملكه — لكن الاختبار يبقى محسومًا هنا) */
export const uuidv4 = v4;
