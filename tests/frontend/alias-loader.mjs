/**
 * ★ محلل وحدة Node يحل استيرادات Vite (بلا امتدادات) في tests:
 * - alias «@/» → resources/js/
 * - الاستيرادات النسبية/المطلقة بلا امتداد → تجربة .js ثم /index.js
 * يُستخدم من tests/frontend/*.test.mjs عبر register().
 */
const EXT = ['', '.js', '/index.js'];

async function tryUrls(urls, context, next) {
  for (const url of urls) {
    try {
      return await next(url, context);
    } catch (err) {
      // نواصل فقط أخطاء الحل — أخطاء تنفيذ الملف الحقيقي تُرمى فورًا
      if (!['ERR_MODULE_NOT_FOUND', 'ERR_UNSUPPORTED_DIR_IMPORT'].includes(err?.code)) {
        throw err;
      }
    }
  }

  throw urls[0]
    ? new Error(`[alias-loader] تعذر حل: ${urls[0]}`)
    : new Error('[alias-loader] specifier فارغ');
}

export async function resolve(specifier, context, next) {
  // 1) alias خاص بـ Vite: @/ → resources/js/
  if (specifier.startsWith('@/')) {
    const base = new URL(specifier.slice(2), new URL('../../resources/js/', import.meta.url)).href;

    return tryUrls(
      EXT.map((e) => base + e),
      context,
      next
    );
  }

  // 2) استيراد نسبي أو ملف بلا امتداد (نمط Vite) — خاصة داخل شجرة resources/js
  if (specifier.startsWith('./') || specifier.startsWith('../')) {
    const parent = context.parentURL;

    if (parent && parent.includes('/resources/js/')) {
      const base = new URL(specifier, parent).href;

      return tryUrls(
        EXT.map((e) => base + e),
        context,
        next
      );
    }
  }

  return next(specifier, context);
}
