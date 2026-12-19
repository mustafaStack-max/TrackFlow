<?php

namespace App\Http\Middleware;

use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Inertia\Middleware;

class HandleInertiaRequests extends Middleware
{
    /**
     * The root template that's loaded on the first page visit.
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
     * ★ حصة سهمية مُخزَّنة — الحصص الثقيلة (عدادات التنقل، ملخص الأصول،
     * فئات وأرصدة الإضافة السريعة، عدّ الإشعارات) كانت تُبناء على كل
     * طلب Inertia: 5+ استعلامات وصفية ضريبةً ثابتة على كل نقرة.
     * الآن تُبنى مرة وتُقرأ من الكاش 60 ثانية، وكل مسار كتابة يُخليها
     * عبر forgetShareCache() فتبقى طازجة عند الحاجة.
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

            'navCounts' => fn () => $request->user()
                ? $this->cachedShare($request, 'nav', fn () => [
                    'accounts' => $request->user()->accounts()->count(),
                    'transactions' => $request->user()->transactions()->count(),
                ])
                : [],

            'navSummary' => fn () => $request->user() ? $this->cachedShare($request, 'nav', function () use ($request) {
                $accounts = $request->user()->accounts()->orderByDesc('balance')->get(['id', 'name', 'balance', 'color_hex']);
                return [
                    'totalNetWorth' => (float) $accounts->sum('balance'),
                    'accountsCount' => $accounts->count(),
                    'accounts' => $accounts,
                ];
            }) : null,

            /* ★ إشعارات: عقد موحّد عبر Presenter — قائمة أولية (تُسحب
               لاحقًا عبر البولينغ في useNotifications) + عدّ غير المقروء
               للشارة. المخبأة مع بقية الحصص */
            'notifications' => fn () => $request->user()
                ? $this->cachedShare($request, 'notif', fn () => \App\Support\NotificationPresenter::presentCollection(
                    $request->user()->notifications()->latest()->take(15)->get()
                ))
                : [],

            'notificationsUnreadCount' => fn () => $request->user()
                ? $this->cachedShare($request, 'notif', fn () => $request->user()->unreadNotifications()->count())
                : 0,

            'quickAdd' => fn () => $request->user() ? $this->cachedShare($request, 'quickAdd', function () use ($request) {
                /* ★ إحصاءات الاستخدام تُغذي ترتيب المنتقي الذكي (الأكثر استعمالًا أولًا) */
                return [
                    'categories' => \App\Models\Category::forUserWithUsage($request->user())
                        ->orderBy('name')
                        ->get(['id', 'name', 'color_hex']),
                    'accounts' => $request->user()->accounts()
                        ->orderByDesc('created_at')
                        ->get(['id', 'name', 'type', 'color_hex', 'balance']),
                ];
            }) : null,
        ];
    }

    /**
     * ★ مفتاح كاش لكل (مجموعة × مستخدم).
     */
    private function shareKey(string $group, int $userId): string
    {
        return "inertia:share:{$group}:{$userId}";
    }

    /**
     * ★ قراءة الحصة من الكاش أو بناؤها وحفظها 60 ثانية.
     */
    private function cachedShare(Request $request, string $group, callable $builder): mixed
    {
        $key = $this->shareKey($group, $request->user()->id);

        $value = Cache::get($key);
        if ($value !== null) {
            return $value;
        }

        $value = $builder();
        Cache::put($key, $value, now()->addSeconds(60));

        return $value;
    }

    /**
     * ★ إخلاء كاش الحصص — تستدعيه مسارات الكتابة وأحداث النماذج
     * (Transaction/Account/Category/Transfer) بعد أي تعديل يحرّف
     * ما تراه الحصص. ثابتة (static) لتسهيل الاستدعاء من المتحكمات
     * والخدمات وأحداث النماذج.
     */
    public static function forgetShareCache(int $userId): void
    {
        foreach (['nav', 'notif', 'quickAdd'] as $group) {
            Cache::forget("inertia:share:{$group}:{$userId}");
        }
    }

    /**
     * ★ تطبيع كل صور flash إلى عقد واحد:
     *   ['success' => true,  'message' => '...']  (Agent/Category/Transfer)
     *   ['success' => 'نص']                        (BudgetController)
     *   ['succes' => true]                         (typo تاريخي في AccountController)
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
