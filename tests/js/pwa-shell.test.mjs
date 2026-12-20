// tests/js/pwa-shell.test.mjs — اختبارات قشرة PWA (المهمة 1)
/*
 * ★ بوابة خروج المرحلة 1: قشرة قابلة للتثبيت — نتحقق برمجيًا من
 * مخرجات البناء الفعلية (لا من النوايا):
 *   1. manifest.webmanifest: الاسم/اللغة/الاتجاه/العرض + أيقونات 192/512/maskable
 *      بمسارات موجودة فعلاً على القرص (شرط كروم للتثبيت على أندرويد).
 *   2. sw.js مخطًّا (precache) ويعرض قشرة التطبيق مع navigateFallback '/'
 *      وحجب /api من التقاطه — مسار المزامنة لاحقًا يجب أن يصل الشبكة دائمًا.
 *   3. blade: رابط manifest + apple-touch-icon موجودان.
 *   4. pwa-icons.py يولّد ملفات صحيحة الأبعاد.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);

const root = new URL('../..', import.meta.url);

test('manifest.webmanifest: بيان كامل صالح للتثبيت', () => {
    const manifest = JSON.parse(readFileSync(new URL('public/build/manifest.webmanifest', root), 'utf8'));

    assert.equal(manifest.name, 'TrackFlow — إدارة المالية الشخصية');
    assert.equal(manifest.short_name, 'TrackFlow');
    assert.equal(manifest.lang, 'ar', 'لغة البيان');
    assert.equal(manifest.dir, 'rtl', 'اتجاه البيان');
    assert.equal(manifest.display, 'standalone', 'فتح ملء الشاشة بلا شريط عنوان');
    assert.equal(manifest.start_url, '/');
    assert.equal(manifest.scope, '/');
});

test('manifest: أيقونات 192/512/maskable بمسارات موجودة فعلًا', () => {
    const manifest = JSON.parse(readFileSync(new URL('public/build/manifest.webmanifest', root), 'utf8'));
    const bySize = Object.fromEntries(manifest.icons.map((i) => [i.sizes, i]));

    assert.ok(bySize['192x192'], 'أيقونة 192');
    assert.ok(bySize['512x512'], 'أيقونة 512');
    assert.ok(Object.values(manifest.icons).some((i) => i.purpose === 'maskable'), 'maskable');

    for (const icon of manifest.icons) {
        /* src في المخرجات نسبة إلى جذر public/ (أصلها includeAssets) */
        const p = new URL(`public/${icon.src}`, root);
        assert.ok(existsSync(p), `الملف موجود: ${icon.src}`);
        assert.ok(statSync(p).size > 1000, `غير فارغ: ${icon.src}`);
    }
});

test('sw.js: قشرة مخطاة مع navigateFallback وحجب /api', () => {
    const sw = readFileSync(new URL('public/build/sw.js', root), 'utf8');

    assert.ok(sw.includes('precacheAndRoute'), 'precache قشرة التطبيق');
    assert.ok(sw.includes('NavigationRoute'), 'مسار ملاحة إلى /');
    assert.ok(sw.includes('createHandlerBoundToURL'), 'navigateFallback إلى /');
    /* النمط مضغوط في المخرجات: /\/api\// — المهم حجب مسار المزامنة عن SW */
    assert.ok(sw.includes('\\/api\\/'), 'حجب /api من SW — المزامنة تصل الخادم مباشرة');
    assert.ok(sw.includes('SKIP_WAITING'), 'سياسة التحديث: انتظار موافقة المستخدم');
});

test('blade: رابط manifest + أيقونة apple-touch', () => {
    const blade = readFileSync(new URL('resources/views/app.blade.php', root), 'utf8');

    assert.ok(blade.includes('rel="manifest"'), 'رابط البيان');
    assert.ok(blade.includes('apple-touch-icon'), 'أيقونة iOS');
    assert.ok(blade.includes('theme-color'), 'لون الثيم');
});

test('vite.config.js: registerType prompt لا auto', () => {
    const cfg = readFileSync(new URL('vite.config.js', root), 'utf8');

    assert.ok(cfg.includes("registerType: 'prompt'"), 'التحديث بموافقة المستخدم');
    assert.ok(!cfg.includes("registerType: 'auto'"), 'لا تحديثًا صامتًا');
});

test('أيقونات PNG بأبعاد صحيحة وغير فارغة', async () => {
    const { default: sizeOf } = await import('image-size').catch(() => ({ default: null }));
    if (!sizeOf) {
        // image-size غير مثبت — تحقق PIL عبر سطر واحد متاح
        const { execFileSync } = await import('node:child_process');
        const probe = (f) => JSON.parse(execFileSync('python3', ['-c',
            `from PIL import Image; import json; im=Image.open('public/icons/${f}'); print(json.dumps({'w': im.width, 'h': im.height}))`]));
        for (const [name, w] of [['icon-192.png', 192], ['icon-512.png', 512], ['maskable-512.png', 512]]) {
            const dim = probe(name);
            assert.equal(dim.w, w, `${name} عرض`);
            assert.equal(dim.h, w, `${name} ارتفاع`);
        }
        return;
    }
    for (const [name, w] of [['icon-192.png', 192], ['icon-512.png', 512], ['maskable-512.png', 512]]) {
        const dim = sizeOf(readFileSync(new URL(`public/icons/${name}`, root)));
        assert.equal(dim.width, w);
        assert.equal(dim.height, w);
    }
});
