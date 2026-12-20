<?php

namespace App\Http\Controllers;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/*
 * ★ إصدار توكن المزامنة — الفصل 7 من خطة PWA.
 *
 * توكن شخصي واحد بقدرة sync حصرًا: إن أُسقط يومًا لا يفتح شيئًا آخر
 * في حسابك. يُصدر عبر جلسة الويب (المستخدم داخل التطبيق) باسم ثابت
 * sync-token — إصدار جديد يسقط القديم (توكن واحد نظيف لا تكدّس).
 */
class SyncTokenController extends Controller
{
    public function issue(Request $request): JsonResponse
    {
        $user = $request->user();

        /* توكن واحد نظيف دائمًا — القديم يُسقط قبل الإصدار */
        $user->tokens()->where('name', 'sync-token')->delete();

        $expiresAt = now()->addDays(30);

        $token = $user->createToken('sync-token', ['sync'], $expiresAt);

        return response()->json([
            'token' => $token->plainTextToken,
            'expires_at' => $expiresAt->toIso8601String(),
        ]);
    }
}
