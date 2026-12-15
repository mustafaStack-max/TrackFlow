<?php

namespace App\Services;

use App\Models\Account;
use App\Models\Category;
use App\Models\RecurringOccurrence;
use App\Models\RecurringRule;
use App\Models\User;
use App\Notifications\RecurringTransaction;
use App\Support\RecurringDateCalculator;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use Throwable;

/**
 * ★ محرك استحقاقات الالتزامات المتكررة (خطة v3 §6.2).
 *
 * generateDue(today): لكل قاعدة مستحقة، داخل DB::transaction واحدة:
 *  1. lockForUpdate على صف القاعدة (لا معنى له على SQLite، حاسم في الإنتاج).
 *  2. while next_due_at <= today:
 *     - تجاوز end_date (شامل) → توقف
 *     - حساب/فئة غير صالحة → تعليق + إشعار عند الانتقال فقط → توقف
 *     - الأقدم من today−14 يومًا → needs_review (بلا تغيير رصيد)
 *     - auto_generate=false → pending + إشعار عند إنشاء السجل حصرًا
 *     - غير ذلك → معاملة من الـ snapshot بتاريخ الاستحقاق + generated
 *       (فشل الإنشاء → savepoint: failed + attempts++ + failure_reason)
 *  3. الإشعارات afterCommit (تدقيق §2/3: TransactionChanged يُطلق داخل
 *     المعاملة قبل commit — إشعاراتنا يجب أن تكون خارجها).
 *  4. فشل قاعدة واحدة لا يوقف الدفعة.
 *
 * approve/skip: دورة موافقة صريحة — الموافقة مرتين لا تنشئ معاملتين،
 * والتجاوز لا يمس الرصيد أبدًا.
 */
class RecurringOccurrenceService
{
    public function __construct(protected TransactionService $transactions)
    {
    }

    /* ================================================================
     * المحرك اليومي
     * ================================================================ */

    /**
     * @return array{checked:int, generated:int, pending:int,
     *              needs_review:int, skipped:int, failed:int,
     *              suspended:int, errors:array<int, string>}
     */
    public function generateDue(CarbonImmutable $today): array
    {
        $today = $today->startOfDay();

        $report = [
            'checked' => 0,
            'generated' => 0,
            'pending' => 0,
            'needs_review' => 0,
            'skipped' => 0,
            'failed' => 0,
            'suspended' => 0,
            'errors' => [],
        ];

        $ruleIds = RecurringRule::query()
            ->where('is_active', true)
            ->whereNotNull('next_due_at')
            // أعمدة date تُخزَّن بصيغة Y-m-d (casts) — مقارنة نصية مباشرة
            ->where('next_due_at', '<=', $today->toDateString())
            ->pluck('id');

        $report['checked'] = $ruleIds->count();

        foreach ($ruleIds as $ruleId) {
            try {
                $counts = DB::transaction(function () use ($ruleId, $today) {
                    $rule = RecurringRule::whereKey($ruleId)->lockForUpdate()->first();

                    // إعادة فحص بعد القفل: ربما عالجها تشغيل متزامن
                    if (! $rule
                        || ! $rule->is_active
                        || $rule->next_due_at?->startOfDay()->gt($today)) {
                        return [];
                    }

                    return $this->processRule($rule, $today);
                });

                foreach ($counts as $key => $n) {
                    if (is_int($n)) {
                        $report[$key] = ($report[$key] ?? 0) + $n;
                    }
                }
            } catch (Throwable $e) {
                $report['failed']++;
                $report['errors'][] = "rule #{$ruleId}: ".$e->getMessage();
                Log::error('recurring:generate rule failed', [
                    'rule_id' => $ruleId,
                    'error' => $e->getMessage(),
                ]);
            }
        }

        return $report;
    }

    /**
     * معالجة قاعدة واحدة داخل معاملتها — ترجع عدّاداتها.
     *
     * @return array<string, int>
     */
    private function processRule(RecurringRule $rule, CarbonImmutable $today): array
    {
        $counts = [
            'generated' => 0,
            'pending' => 0,
            'needs_review' => 0,
            'skipped' => 0,
            'failed' => 0,
            'suspended' => 0,
        ];

        $anchor = CarbonImmutable::instance($rule->start_date->copy()->startOfDay());

        while ($rule->next_due_at !== null && $rule->next_due_at->startOfDay()->lte($today)) {
            $due = CarbonImmutable::instance($rule->next_due_at->copy()->startOfDay());

            // 1) end_date شامل: يوم الاستحقاق الأخير يُعالج ثم نتوقف
            if ($rule->end_date && $due->gt($rule->end_date->copy()->startOfDay())) {
                break;
            }

            // 2) قابلية الاستخدام — تعليق عند الانتقال فقط (لا يوميًا)
            [$account, $category, $reason] = $this->usabilityCheck($rule);
            if ($reason !== null) {
                $wasActive = $rule->is_active;
                $rule->is_active = false;
                $rule->suspended_reason = $reason;
                $rule->save();

                if ($wasActive) {
                    $counts['suspended']++;
                    $this->notify($rule->user, RecurringTransaction::SCENE_SUSPENDED, [
                        'rule_name' => $rule->name,
                        'reason' => $reason,
                        'rule_uuid' => $rule->uuid,
                    ]);
                }

                break;
            }

            $occurrence = RecurringOccurrence::firstOrCreate(
                [
                    'recurring_rule_id' => $rule->id,
                    'due_date' => $due->toDateString(),
                ],
                array_merge($this->snapshotPayload($rule, $account, $category), [
                    'status' => RecurringOccurrence::STATUS_PENDING,
                ]),
            );

            if (! $occurrence->wasRecentlyCreated) {
                // سجل موجود من تشغيل سابق (القيد الفريد) — لا تكرار، تقديم فقط
                $counts['skipped']++;
                if (! $this->tryAdvance($rule, $anchor, $due)) {
                    break; // أمان: موعد لا يتقدم — لا يجب أن يقع أبدًا
                }
                continue;
            }

            if ($due->lt($today->subDays(14))) {
                // 3) D6: الأقدم من 14 يومًا → تحتفظ مراجعتك — بلا تغيير رصيد
                $occurrence->update(['status' => RecurringOccurrence::STATUS_NEEDS_REVIEW]);
                $counts['needs_review']++;
                $this->notify($rule->user, RecurringTransaction::SCENE_NEEDS_REVIEW, [
                    'rule_name' => $rule->name,
                    'amount' => (float) $occurrence->amount_snapshot,
                    'currency' => $occurrence->currency_snapshot,
                    'due_date' => $occurrence->due_date->toDateString(),
                    'rule_uuid' => $rule->uuid,
                    'occurrence_id' => $occurrence->id,
                ]);
            } elseif (! $rule->auto_generate) {
                // 4) «اسألني» — سجل واحد + إشعار واحد (wasRecentlyCreated أعلاه)
                $counts['pending']++;
                $this->notify($rule->user, RecurringTransaction::SCENE_PENDING, [
                    'rule_name' => $rule->name,
                    'amount' => (float) $occurrence->amount_snapshot,
                    'currency' => $occurrence->currency_snapshot,
                    'due_date' => $occurrence->due_date->toDateString(),
                    'rule_uuid' => $rule->uuid,
                    'occurrence_id' => $occurrence->id,
                ]);
            } else {
                // 5) توليد تلقائي — فشل الإنشاء لا يترك رصيدًا جزئيًا:
                //    savepoint متداخل يتراجع لما دونه، ويُحفظ failed محاولة
                try {
                    $transaction = DB::transaction(
                        fn () => $this->transactions->create(
                            $rule->user,
                            $this->transactionPayload($occurrence, $rule),
                        )
                    );

                    $occurrence->update([
                        'status' => RecurringOccurrence::STATUS_GENERATED,
                        'transaction_id' => $transaction->id,
                        'processed_at' => now(),
                    ]);

                    $counts['generated']++;
                    $this->notify($rule->user, RecurringTransaction::SCENE_GENERATED, [
                        'rule_name' => $rule->name,
                        'amount' => (float) $occurrence->amount_snapshot,
                        'currency' => $occurrence->currency_snapshot,
                        'due_date' => $occurrence->due_date->toDateString(),
                        'rule_uuid' => $rule->uuid,
                        'occurrence_id' => $occurrence->id,
                    ]);
                } catch (Throwable $e) {
                    $occurrence->update([
                        'status' => RecurringOccurrence::STATUS_FAILED,
                        'attempts' => $occurrence->attempts + 1,
                        'failure_reason' => Str::limit($e->getMessage(), 180),
                        'processed_at' => now(),
                    ]);

                    $counts['failed']++;
                    $this->notify($rule->user, RecurringTransaction::SCENE_FAILED, [
                        'rule_name' => $rule->name,
                        'amount' => (float) $occurrence->amount_snapshot,
                        'currency' => $occurrence->currency_snapshot,
                        'due_date' => $occurrence->due_date->toDateString(),
                        'reason' => Str::limit($e->getMessage(), 120),
                        'rule_uuid' => $rule->uuid,
                        'occurrence_id' => $occurrence->id,
                    ]);
                }
            }

            // 6) دائمًا من المرساة الأصلية — لا انزياح
            if (! $this->tryAdvance($rule, $anchor, $due)) {
                break; // أمان: موعد لا يتقدم — لا يجب أن يقع أبدًا
            }
        }

        return $counts;
    }

    /* ================================================================
     * دورة الموافقة — approve / skip
     * ================================================================ */

    /**
     * موافقة صريحة: معاملة واحدة من الـ snapshot بتاريخ الاستحقاق.
     * الموافقة مرتين لا تنشئ معاملتين (رفض مهذب).
     *
     * @return array{transaction_id:int, message:string}
     */
    public function approve(RecurringOccurrence $occurrence): array
    {
        return DB::transaction(function () use ($occurrence) {
            $locked = RecurringOccurrence::whereKey($occurrence->id)
                ->lockForUpdate()
                ->firstOrFail();

            if (! $locked->isApprovable()) {
                throw new \Exception('عولج هذا الاستحقاق مسبقًا — لا حاجة لإعادة التسجيل.');
            }

            $rule = $locked->rule()->lockForUpdate()->firstOrFail();

            $transaction = $this->transactions->create(
                $rule->user,
                $this->transactionPayload($locked, $rule),
            );

            $locked->update([
                'status' => RecurringOccurrence::STATUS_GENERATED,
                'transaction_id' => $transaction->id,
                'processed_at' => now(),
            ]);

            $this->notify($rule->user, RecurringTransaction::SCENE_GENERATED, [
                'rule_name' => $rule->name,
                'amount' => (float) $locked->amount_snapshot,
                'currency' => $locked->currency_snapshot,
                'due_date' => $locked->due_date->toDateString(),
                'rule_uuid' => $rule->uuid,
                'occurrence_id' => $locked->id,
            ]);

            return [
                'transaction_id' => $transaction->id,
                'message' => 'تم تسجيل المعاملة بنجاح (بتاريخ الاستحقاق الأصلي).',
            ];
        });
    }

    /**
     * تجاوز صريح: skipped + processed_at فقط — بلا أي تغيير رصيد.
     * يشمل failed (سجّلها المستخدم يدويًا أو قرر تركها).
     *
     * @return array{message:string}
     */
    public function skip(RecurringOccurrence $occurrence): array
    {
        return DB::transaction(function () use ($occurrence) {
            $locked = RecurringOccurrence::whereKey($occurrence->id)
                ->lockForUpdate()
                ->firstOrFail();

            if (! $locked->isSkippable()) {
                throw new \Exception('عولج هذا الاستحقاق مسبقًا.');
            }

            $locked->update([
                'status' => RecurringOccurrence::STATUS_SKIPPED,
                'processed_at' => now(),
            ]);

            return ['message' => 'تم تجاوز الاستحقاق دون تغيير الرصيد.'];
        });
    }

    /* ================================================================
     * مساعدات خاصة
     * ================================================================ */

    /** @return array{0:?Account, 1:?Category, 2:?string} سبب التعليق إن وُجد */
    private function usabilityCheck(RecurringRule $rule): array
    {
        $account = Account::find($rule->account_id);
        $category = Category::find($rule->category_id);

        $reason = match (true) {
            $account === null => 'الحساب المرتبط غير موجود أو محذوف',
            ! $account->is_active => 'الحساب المرتبط غير نشط',
            $account->currency !== $rule->currency => 'عملة الحساب تغيّرت ولا تطابق عملة الالتزام',
            $category === null => 'الفئة المرتبطة غير موجودة أو محذوفة',
            default => null,
        };

        return [$account, $category, $reason];
    }

    /** Snapshot كامل وقت إنشاء السجل — لا يتأثر بتعديل القاعدة لاحقًا. */
    private function snapshotPayload(RecurringRule $rule, ?Account $account, ?Category $category): array
    {
        return [
            'amount_snapshot' => $rule->amount,
            'currency_snapshot' => $rule->currency,
            'type_snapshot' => $rule->type,
            'account_id_snapshot' => $rule->account_id,
            'category_id_snapshot' => $rule->category_id,
            'account_name_snapshot' => Str::limit($account?->name ?? '—', 60, ''),
            'category_name_snapshot' => Str::limit($category?->name ?? '—', 60, ''),
        ];
    }

    /** معاملة من الـ snapshot بتاريخ الاستحقاق — الوصف = الاسم + (التزام متكرر). */
    private function transactionPayload(RecurringOccurrence $occurrence, RecurringRule $rule): array
    {
        return [
            'account_id' => $occurrence->account_id_snapshot,
            'category_id' => $occurrence->category_id_snapshot,
            'type' => $occurrence->type_snapshot,
            'amount' => (float) $occurrence->amount_snapshot,
            'currency' => $occurrence->currency_snapshot,
            'transaction_date' => $occurrence->due_date->toDateString(),
            'description' => $rule->name.' (التزام متكرر)',
        ];
    }

    private function advance(RecurringRule $rule, CarbonImmutable $anchor, CarbonImmutable $due): CarbonImmutable
    {
        return RecurringDateCalculator::nextOccurrenceAfter(
            $anchor,
            $rule->frequency,
            $due,
        );
    }

    /** تقديم الموعد مع حارس تقدم — يمنع أي حلقة لا نهائية نظرية. */
    private function tryAdvance(RecurringRule $rule, CarbonImmutable $anchor, CarbonImmutable $due): bool
    {
        $advanced = $this->advance($rule, $anchor, $due);

        if (! $advanced->gt($due)) {
            return false;
        }

        $rule->next_due_at = $advanced->toDateString();
        $rule->save();

        return true;
    }

    /** إرسال بعد الـ commit حصرًا — إشعار قبل commit قد يعلق على تراجع. */
    private function notify(User $user, string $scene, array $ctx): void
    {
        DB::afterCommit(function () use ($user, $scene, $ctx) {
            $user->notify(new RecurringTransaction($scene, $ctx));
        });
    }
}
