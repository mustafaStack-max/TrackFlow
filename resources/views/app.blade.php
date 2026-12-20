<!DOCTYPE html>
<html lang="{{ str_replace('_', '-', app()->getLocale()) }}">
    <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1">

        {{-- ★ csrf-token: طبقة http.js في الواجهة تلتقطها لكل نداءات POST (تعليم المقروء...) --}}
        <meta name="csrf-token" content="{{ csrf_token() }}">

        <title inertia>{{ config('app.name', 'Laravel') }}</title>

        <!-- Fonts -->
         <link rel="preconnect" href="https://fonts.googleapis.com" />
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
<link
    href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@400;500;600;700&family=Rajdhani:wght@500;600;700&family=Share+Tech+Mono&display=swap"
    rel="stylesheet"
/>
        <link rel="preconnect" href="https://fonts.bunny.net">
        <link href="https://fonts.bunny.net/css?family=figtree:400,500,600&display=swap" rel="stylesheet" />
        <link rel="icon" type="image/svg+xml" href="/logo.svg">
        <link rel="apple-touch-icon" href="/icons/icon-192.png">

<meta name="theme-color" content="#eef3f0" media="(prefers-color-scheme: light)">

{{-- ★ PWA (المرحلة 1 من الخطة): بيان التطبيق من مخرجات vite-plugin-pwa —
     قبلinstallprompt يتحقق كروم من manifest بأيقونة ≥144px + start_url.
     في dev لا يُبنى الملف فيبقى الرابط غائبًا بلا ضرر (تثبيت إنتاجي فقط). --}}
<link rel="manifest" href="/build/manifest.webmanifest">


        <!-- Scripts -->
        @routes
        @viteReactRefresh
        @vite(['resources/js/app.jsx', "resources/js/Pages/{$page['component']}.jsx"])
        @inertiaHead
    </head>
    <body class="font-sans antialiased">
        @inertia
    </body>
</html>
