import { defineConfig } from 'vite';
import laravel from 'laravel-vite-plugin';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
    plugins: [
        laravel({
            input: 'resources/js/app.jsx',
            refresh: true,
        }),
        react(),
        VitePWA({
            /* ★ سياسة "prompt" لا "auto" — النسخة الجديدة تنتظر موافقة
               المستخدم قبل التفعيل (الفصل 1 من خطة PWA: لا صفحة معطوبة
               في منتصف الاستخدام، والتحديث آمن عند إغلاق كل الصفحات). */
            registerType: 'prompt',
            injectRegister: false,
            includeAssets: ['favicon.ico', 'logo.svg', 'logo-tile.svg'],
            manifest: {
                name: 'TrackFlow — إدارة المالية الشخصية',
                short_name: 'TrackFlow',
                description: 'تتبّع معاملاتك وحساباتك وأهدافك المالية — يعمل دون اتصال ويزامن تلقائيًا عند عودة الشبكة.',
                dir: 'rtl',
                lang: 'ar',
                start_url: '/',
                scope: '/',
                display: 'standalone',
                orientation: 'portrait',
                theme_color: '#eef3f0',
                background_color: '#eef3f0',
                icons: [
                    { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
                    { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
                    { src: 'icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
                ],
            },
            workbox: {
                /* قشرة التطبيق: precache للأصول المبنية (JS/CSS المهمة
                   index.html) — تُخزن عند أول زيارة فيفتح التطبيق فورًا
                   حتى بلا شبكة (الطبقة 1 من الخطة). */
                globPatterns: ['**/*.{js,css,svg,ico,png,woff2}'],
                navigateFallback: '/',
                navigateFallbackDenylist: [/\/api\//, /\/sanctum\//, /build\/manifest/],
                /* بلا runtime caching في هذه المرحلة — قراءة "آخر حالة"
                   يعرضها Inertia من رد آخر زيارة، لا من شبكة كاش. */
                runtimeCaching: [],
            },
            devOptions: { enabled: false },
        }),
    ],
});
