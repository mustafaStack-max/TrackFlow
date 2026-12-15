<?php

use App\Services\Agent\ActionConfirmationService;
use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schedule;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

/*
|--------------------------------------------------------------------------
| الالتزامات المتكررة — المحرك اليومي (خطة v3 §8)
|--------------------------------------------------------------------------
| 06:00 بتوقيت التطبيق UTC = 07:00 بتوقيت المغرب (قرار D7 — كل
| مقارنات التواريخ بتوقيت التطبيق). withoutOverlapping يمنع تشغيلين
| متزامنين؛ القيد الفريد يضمن عدم التكرار مهما حدث (§2/7).
| على جهازك: php artisan schedule:work — في الإنتاج: cron كل دقيقة
| يستدعي schedule:run. لا حاجة لعامل طابور في v1 (إشعارات متزامنة).
*/

Schedule::command('recurring:generate')
    ->dailyAt('06:00')
    ->withoutOverlapping();

/* ★ تنظيف إجراءات الوكيل المنتهية — دالة موجودة ومدققة (§2/10) */

Schedule::call(fn () => app(ActionConfirmationService::class)->cleanupExpired())
    ->daily();
