<?php

namespace App\Http\Controllers;

use App\Services\SyncService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/*
 * ★ POST /api/sync — واجهة المزامنة الواحدة (الفصل 4، الطبقة 3 من خطة PWA).
 *
 * الترويسة: توكن Sanctum شخصي بقدرة sync (Authorization: Bearer) لا كوكي
 * الجلسة الذي تنتهي صلاحيته — هذا ما يضمن دفع البيانات «باسمك» حتى بعد
 * انقطاع طويل.
 *
 * العقد (الفصل 6):
 *   طلب:  { device_id, since, ops: [{op_id, entity, uuid, op, payload}] }
 *   رد:   { verdicts: [{op_id, verdict, row?}], changes: {...}, server_time }
 *
 * مصادقة الطبقة: middleware auth:sanctum + ability:sync (مسار api).
 * عزل بيانات المستخدم داخل SyncService يبدأ من user_id التوكن حصرًا.
 */
class SyncController extends Controller
{
    public function __construct(private SyncService $sync)
    {
    }

    public function __invoke(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'device_id' => ['nullable', 'string', 'max:64'],
            'since' => ['nullable', 'date'],
            'ops' => ['array', 'max:100'],
            'ops.*.op_id' => ['required', 'uuid'],
            'ops.*.entity' => ['required', 'string', 'max:32'],
            'ops.*.uuid' => ['required', 'uuid'],
            'ops.*.op' => ['required', 'string', 'in:create,update,delete'],
            'ops.*.payload' => ['array'],
        ]);

        $user = $request->user();

        $verdicts = $this->sync->processBatch($user, $validated['ops'] ?? []);

        $changes = $this->sync->changesSince($user, $validated['since'] ?? null);

        return response()->json([
            'verdicts' => $verdicts,
            'changes' => $changes,
            'server_time' => now()->toIso8601String(),
        ]);
    }
}
