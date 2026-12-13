<?php

namespace App\Http\Middleware;

use App\Models\Category;
use App\Support\NotificationPresenter;
use Illuminate\Http\Request;
use Inertia\Middleware;

class HandleInertiaRequests extends Middleware
{
    /**
     * The root template that is loaded on the first page visit.
     *
     * @var string
     */
    protected $rootView = 'app';

    /**
     * Determine the current asset version.
     */
    public function version(Request $request): ?string
    {
        return parent::version($request);
    }

    /**
     * Define the props that are shared by default.
     *
     * @return array<string, mixed>
     */
    public function share(Request $request): array
    {
        return [
            ...parent::share($request),

            'auth' => [
                'user' => $request->user(),
            ],

            'navCounts' => fn () => $request->user() ? [
                'accounts' => $request->user()->accounts()->count(),
                'transactions' => $request->user()->transactions()->count(),
            ] : [],

            'navSummary' => fn () => $request->user() ? (function () use ($request) {
                $accounts = $request->user()->accounts()->orderByDesc('balance')->get(['id', 'name', 'balance', 'color_hex']);
                return [
                    'totalNetWorth' => (float) $accounts->sum('balance'),
                    'accountsCount' => $accounts->count(),
                    'accounts' => $accounts,
                ];
            })() : null,

            /* ★ إشعارات: عقد موحّد عبر Presenter (يُقيَّم كسولًا مرة واحدة)
               + عدّ غير المقروء منفصل — يغذي شارة الجرس بلا استعلام القائمة */
            'notifications' => fn () => $request->user()
                ? NotificationPresenter::presentCollection(
                    $request->user()->notifications()->latest()->take(15)->get()
                )
                : [],

            'notificationsUnreadCount' => fn () => $request->user()
                ? $request->user()->unreadNotifications()->count()
                : 0,

                'quickAdd' => fn () => $request->user() ? [
                /* ★ إحصاءات الاستخدام تُغذي ترتيب المنتقي الذكي (الأكثر استعمالًا أولًا) */
                'categories' => Category::forUserWithUsage($request->user())
                    ->orderBy('name')
                    ->get(['id', 'name', 'color_hex']),
                'accounts' => $request->user()->accounts()
                    ->orderByDesc('created_at')
                    ->get(['id', 'name', 'type', 'color_hex', 'balance']),
            ] : null,
        ];
    }
}