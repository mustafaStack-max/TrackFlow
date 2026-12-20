// resources/js/offline/httpRelay.js — جسر طبقة الشبكة الموحّدة إلى offline/
/*
 * ★ نفس دوال http الموحّدة (CSRF + كوكيز الجلسة + Promise لا يرمي)،
 * معاد تصديرها بمسار نسبي حتى تُحمّل وحدات offline/ في اختبارات
 * node --test مباشرة (alias '@' يُحل فقط داخل Vite).
 * التنفيذ الوحيد يبقى resources/js/shared/lib/http.js — هذا ملف جسر
 * لا نسخة ثانية.
 */
export { post, get, request, csrfToken } from '../shared/lib/http.js';
