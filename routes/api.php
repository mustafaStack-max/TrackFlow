<?php

/*
 * ★ مسارات API للمزامنة — خطة PWA (الفصل 4، الطبقة 3).
 *
 * المصادقة: توكن Sanctum شخصي بقدرة sync حصرًا (Authorization: Bearer)
 * لا كوكي الجلسة — التوكن طويل العمر قابل للإبطال الفوري من الخادم
 * (الفصل 7: إن أُسقط يومًا لا يفتح شيئًا آخر في حسابك).
 * الحماية من الإفراط: throttleApi مضبوط مركزيًا في bootstrap/app.php.
 */
use App\Http\Controllers\SyncController;
use Illuminate\Support\Facades\Route;

/*
 * ★ إصدار/تجديد توكن المزامنة — بجلسة الويب (المستخدم داخل التطبيق)،
 * ثم يعيش التوكن بعدها مستقلًا عن انتهاء الجلسة. المتصفح يطلبه مرة عند
 * أول مزامنة ويعيد طلبه عند 401 (انتهاء التوكن) — رسالة «أعد تسجيل
 * الدخول» تبقى السقوط الأخير (الفصل 9).
 */
Route::middleware('auth')->get('/sync/token', [\App\Http\Controllers\SyncTokenController::class, 'issue'])->name('sync.token');

Route::middleware(['auth:sanctum', 'ability:sync'])->group(function () {
    Route::post('/sync', SyncController::class)->name('sync.batch');
});
