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

            /* ★ رسائل النجاح/الخطأ عبر redirect()->with() —
               عقد موحّد: { success: bool, message: str } أو نص 'success'
               يُطبَّع هنا ليصل الواجهة دائمًا بنفس الشكل */
            'flash' => fn () => $this->normalizeFlash($request),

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

    /**
     * ★ تطبيع كل صور flash إلى عقد واحد:
     *   ['success' => true,  'message' => '...']  (Agent/Category/Transfer)
     *   ['success' => 'نص']                        (BudgetController)
     *   ['succes' => true]                         (typo قديم في AccountController)
     *   session('status')                          (Auth)
     * ────────────────────────────────────────────
     * الناتج دائمًا: { type: 'success'|'error', message: string } | null
     */
    protected function normalizeFlash(Request $request): ?array
    {
        /* ملاحظة دلالة Laravel: with(['success' => true, 'message' => 'نص'])
           يضع في الجلسة مفتاحين منفصلين: success=true, message='نص' — وليس مصفوفة. */

        $success = $request->session()->get('success');
        $message = $request->session()->get('message');
        $succes  = $request->session()->get('succes'); /* typo تاريخي في AccountController */

        /* أ) عقد Agent/Category/Transfer/Account: success(bool) + message(str) */
        if ($message !== null && ($success !== null || $succes !== null)) {
            $ok = filter_var($succes ?? $success, FILTER_VALIDATE_BOOLEAN);
            return [
                'type' => $ok ? 'success' : 'error',
                'message' => (string) $message,
            ];
        }

        /* ب) with('success', 'نص') — BudgetController */
        if (is_string($success) && $success !== '') {
            return ['type' => 'success', 'message' => $success];
        }

        /* ج) أخطاء validation (withErrors) — تعرضها النماذج حقلًا بحقل */
        if ($request->session()->has('errors')) {
            return null;
        }

        /* د) status (Auth) */
        $status = $request->session()->get('status');
        if (is_string($status) && $status !== '') {
            return ['type' => 'info', 'message' => $status];
        }

        return null;
    }
}