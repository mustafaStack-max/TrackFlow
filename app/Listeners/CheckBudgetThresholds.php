<?php

namespace App\Listeners;

use App\Events\TransactionChanged;
use App\Models\Budget;
use App\Notifications\BudgetAlert;
use App\Services\BudgetService;
use Illuminate\Support\Carbon;

/**
 * ★ فحص عتبات الميزانية بعد تغيّر معاملة — نطاق محصور لا مسح شامل.
 *
 * المشكلة: كان المستمع يستدعي buildSummary() فيعيد حساب كل ميزانيات
 * المستخدم (مصروف كل فئة × كل الدورات) داخل مسار الكتابة نفسه —
 * مع 20 ميزانية ومعاملات متكررة هذا عبء غير ضروري في كل عملية حفظ.
 *
 * الحقائق التي يبنى عليها الحصر:
 *  1. معاملة إنفاق على فئة C لا تحرّف مصروف أي فئة أخرى —
 *     ميزانيات الفئات الأخرى بحالتها قبل الحدث وبعده سواء.
 *  2. الميزانية الشاملة (category_id=null) تجمع كل الفئات —
 *     يجب أن تُفحص مع كل معاملة إنفاق.
 *  3. معاملة دخل لا تمس ميزانية أبدًا (spentMap يستعلم type=expense).
 *
 * نُقيِّم ميزانيات المعاملة (فئتها + الشاملة، إن كانت إنفاقًا) عبر
 * summarizeBudget نفسه — نفس الرياضيات الحرفية لـ buildSummary،
 * بلا أي إعادة اكتشاف للعتبات.
 */
class CheckBudgetThresholds
{
    public function __construct(protected BudgetService $service) {}

    public function handle(TransactionChanged $event): void
    {
        $transaction = $event->transaction;
        $user = $transaction->user;
        if (! $user) return;

        /* دخل لا يمس ميزانية — spentMap يقصي type=expense */
        if ($transaction->type !== 'expense') return;

        $periodKey = now()->format('Y-m');
        $anchor = now();

        /*
         * الحصر: ميزانيات فئة المعاملة + الشاملة فقط، النشطة.
         * إن أنشئت/حُرّفت المعاملة على فئة بلا ميزانية ولا شاملة —
         * استعلام واحد خفيف لا صفوف له، انتهى.
         */
        $budgets = Budget::query()
            ->forUser($user->id)
            ->active()
            ->where(function ($q) use ($transaction) {
                $q->where('category_id', $transaction->category_id)
                    ->orWhereNull('category_id');
            })
            ->get();

        if ($budgets->isEmpty()) return;

        /*
         * خرائط المصروف للفترات المعنية فقط — لكل دورة مختلفة
         * (monthly/weekly/yearly) استعلامان (الحالي + السابق لـ rollover)
         * بدل خرائط buildSummary الكاملة.
         */
        $currentMaps = [];
        $prevMaps = [];
        foreach ($budgets->pluck('period')->unique() as $period) {
            [$s, $e] = $this->service->periodBounds($period, $anchor);
            $currentMaps[$period] = $this->service->spentMap($user, $s, $e);
            $pa = $this->service->previousAnchor($period, $anchor);
            [$ps, $pe] = $this->service->periodBounds($period, $pa);
            $prevMaps[$period] = $this->service->spentMap($user, $ps, $pe);
        }

        foreach ($budgets as $budget) {
            $item = $this->service->summarizeBudget(
                $budget,
                $anchor,
                $currentMaps[$budget->period] ?? [],
                $prevMaps[$budget->period] ?? []
            );

            $level = match ($item['status']) {
                'exceeded' => 'critical',
                'warning'  => 'warn',
                default    => 'none',
            };

            if ($level === 'none') continue;

            if ($budget->alerted_period === $periodKey) {
                if ($budget->alerted_level === $level) continue;
                if ($budget->alerted_level === 'critical') continue;
            }

            $budget->update([
                'alerted_period' => $periodKey,
                'alerted_level'  => $level,
            ]);

            $user->notify(new BudgetAlert($item['name'], $item, $level));

            /* ★ إخلاء حصة Inertia — إشعار جديد يرفع عدّاد الجرس */
            \App\Http\Middleware\HandleInertiaRequests::forgetShareCache($user->id);
        }
    }
}
