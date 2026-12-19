<?php

namespace App\Http\Controllers;

use App\Http\Middleware\HandleInertiaRequests;
use App\Support\NotificationPresenter;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;

class NotificationController extends Controller
{
    private const MAX_LIMIT = 50;

    /**
     * ★ GET /notifications — JSON دائمًا (البولينغ والطلب الأولي).
     * يدعم ?limit= (1..50) و?filter=unread و?before=<ISO>
     * — before يجلب الأقدم من تاريخ معطى (لمؤشر ترقيم حقيقي في "عرض المزيد").
     */
    public function index(Request $request): JsonResponse
    {
        $limit = min(self::MAX_LIMIT, max(1, (int) $request->integer('limit', 15)));
        $filter = $request->string('filter')->value(); // all|unread
        $before = $request->date('before'); // ?before=ISO — يقيّد الجلب للأقدم منه

        $query = $request->user()->notifications()->latest();

        if ($filter === 'unread') {
            $query->whereNull('read_at');
        }
        if ($before) {
            $query->where('created_at', '<', $before);
        }

        return response()->json([
            'notifications' => NotificationPresenter::presentCollection(
                $query->limit($limit)->get()
            ),
            'unread_count' => $request->user()->unreadNotifications()->count(),
            'before' => $before?->toISOString(),
            'server_time' => now()->toIso8601String(),
        ]);
    }

    /**
     * ★ POST /notifications/read-all — مزدوج السلوك:
     * JSON يردّ القاعة المحدثة كاملة + unread=0 (لا يحتاج العميل جلبًا بعده)،
     * redirect للتوافق مع أي استدعاء قديم.
     */
    public function readAll(Request $request): JsonResponse|RedirectResponse
    {
        $user = $request->user();

        $user->unreadNotifications()->update(['read_at' => now()]);

        /* ★ إخلاء حصة Inertia — عدّاد الجرس المشترك تصلّب الآن
           على صفر بينما الكاش يقول غير ذلك */
        HandleInertiaRequests::forgetShareCache($user->id);

        if ($request->expectsJson()) {
            $fresh = $user->notifications()->latest()->take(self::MAX_LIMIT)->get();

            return response()->json([
                'ok' => true,
                'unread_count' => 0,
                /* ★ القائمة بعد القراءة — يلغي حاجة GET تالية وسباقها المحتمل */
                'notifications' => NotificationPresenter::presentCollection($fresh),
            ]);
        }

        return back();
    }

    /**
     * ★ POST /notifications/{id}/read — مزدوج السلوك كذلك.
     */
    public function read(Request $request, string $notificationId): JsonResponse|RedirectResponse
    {
        $notification = $request->user()
            ->notifications()
            ->findOrFail($notificationId);

        $notification->markAsRead();

        /* ★ إخلاء حصة Inertia — عدّاد الجرس المشترك نزل واحدًا */
        HandleInertiaRequests::forgetShareCache($request->user()->id);

        if ($request->expectsJson()) {
            return response()->json([
                'ok' => true,
                'notification' => NotificationPresenter::present($notification),
                'unread_count' => $request->user()->unreadNotifications()->count(),
            ]);
        }

        return back();
    }
}
