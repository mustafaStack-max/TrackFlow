<?php

namespace App\Services;

use App\Models\Account;
use App\Models\Category;
use App\Models\RecurringOccurrence;
use App\Models\RecurringRule;
use App\Models\User;
use App\Support\RecurringDateCalculator;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * ★ خدمة إدارة قواعد الالتزامات المتكررة (خطة v3 §6.1).
 *
 * حدود المسؤولية: إنشاء/تعديل/إيقاف-استئناف/حذف القواعد + ملخص
 * الصفحة (§9) + مقترحات التثبيت (§12). محرك الاستحقاقات (التوليد
 * المالي) في RecurringOccurrenceService — لا التباس بين الطبقتين.
 */
class RecurringRuleService
{
    /* ================================================================
     * إنشاء
     * ================================================================ */

    /**
     * next_due_at = start_date حرفيًا — حتى لو ماضيًا؛ الفائت يذهب
     * مباشرة لمسار D6 (توليد إن ≤14 يومًا وإلا needs_review).
     * لا سلوك ضمني.
     */
    public function create(User $user, array $data): RecurringRule
    {
        [$account] = $this->assertAccountAndCategoryAreUsable(
            $user,
            (int) $data['account_id'],
            (int) $data['category_id'],
        );

        $rule = RecurringRule::create([
            'user_id' => $user->id,
            'name' => $data['name'],
            'type' => $data['type'],
            'amount' => $data['amount'],
            // ★ العملة تُشتق من الحساب ولا تُقبل من العميل إطلاقًا —
            // قيد المساواة (§7.1) محفوظ بالبناء، والمحرك يعيد فحصه يوميًا.
            'currency' => $account->currency,
            'category_id' => $data['category_id'],
            'account_id' => $data['account_id'],
            'frequency' => $data['frequency'],
            'start_date' => $data['start_date'],
            'end_date' => $data['end_date'] ?? null,
            'is_active' => true,
            'auto_generate' => (bool) ($data['auto_generate'] ?? true),
            'next_due_at' => $data['start_date'],
            'notes' => $data['notes'] ?? null,
        ]);

        return $rule->refresh();
    }

    /* ================================================================
     * تعديل — سياسات §6.1 الصارمة
     * ================================================================ */

    /**
     * تعديل المبلغ/الحساب/الفئة لا يمس المعاملات ولا snapshots —
     * يسري على القادم فقط.
     *
     * تعديل الدورية/start_date: يُعاد حساب next_due_at من المرساة
     * الجديدة (= start_date الجديدة حرفيًا) — لكن ممنوع أثناء وجود
     * استحقاق pending/needs_review دون معالجة (قفل + فحص داخل
     * المعاملة، كما توجّه الخطة).
     */
    public function update(RecurringRule $rule, array $data): RecurringRule
    {
        return DB::transaction(function () use ($rule, $data) {
            $fresh = RecurringRule::whereKey($rule->id)->lockForUpdate()->firstOrFail();

            $newFrequency = $data['frequency'] ?? $fresh->frequency;
            $newStart = isset($data['start_date'])
                ? CarbonImmutable::parse($data['start_date'])->toDateString()
                : $fresh->start_date->toDateString();

            $scheduleChanged = $newFrequency !== $fresh->frequency
                || $newStart !== $fresh->start_date->toDateString();

            if ($scheduleChanged) {
                $hasOpen = $fresh->occurrences()
                    ->whereIn('status', [
                        RecurringOccurrence::STATUS_PENDING,
                        RecurringOccurrence::STATUS_NEEDS_REVIEW,
                    ])
                    ->exists();

                if ($hasOpen) {
                    throw ValidationException::withMessages([
                        'frequency' => 'عالج الاستحقاقات المعلقة أولًا (سجّلها أو تجاوزها) قبل تغيير جدولة الالتزام.',
                    ]);
                }
            }

            if (isset($data['account_id']) || isset($data['category_id'])) {
                $this->assertAccountAndCategoryAreUsable(
                    $fresh->user,
                    (int) ($data['account_id'] ?? $fresh->account_id),
                    (int) ($data['category_id'] ?? $fresh->category_id),
                );

                if (isset($data['account_id'])) {
                    $account = Account::find((int) $data['account_id']);
                    $fresh->currency = $account->currency;
                }
            }

            $fresh->fill([
                'name' => $data['name'] ?? $fresh->name,
                'type' => $data['type'] ?? $fresh->type,
                'amount' => $data['amount'] ?? $fresh->amount,
                'category_id' => $data['category_id'] ?? $fresh->category_id,
                'account_id' => $data['account_id'] ?? $fresh->account_id,
                'frequency' => $newFrequency,
                'start_date' => $newStart,
                'end_date' => array_key_exists('end_date', $data)
                    ? ($data['end_date'] ?: null)
                    : $fresh->end_date,
                'auto_generate' => array_key_exists('auto_generate', $data)
                    ? (bool) $data['auto_generate']
                    : $fresh->auto_generate,
                'notes' => array_key_exists('notes', $data)
                    ? ($data['notes'] ?: null)
                    : $fresh->notes,
            ]);

            if ($scheduleChanged) {
                // المرساة الجديدة ⇒ أول موعد = start_date حرفيًا (كما عند الإنشاء)
                $fresh->next_due_at = $newStart;
            }

            $fresh->save();

            return $fresh->refresh();
        });
    }

    /* ================================================================
     * إيقاف / استئناف (D3)
     * ================================================================ */

    /**
     * الاستئناف قرار مستخدم — لا استئناف تلقائي بعد عودة الحساب.
     * سياسة D6 على الفائت تُطبَّق تلقائيًا في أول تشغيل للمحرك
     * لأن next_due_at بقي على تاريخه الأصلي.
     */
    public function toggle(RecurringRule $rule): RecurringRule
    {
        $rule->is_active = ! $rule->is_active;

        if ($rule->is_active) {
            $rule->suspended_reason = null;
        }

        $rule->save();

        return $rule->refresh();
    }

    /** الحذف ناعم دائمًا — المعاملات وسجل الاستحقاقات يبقى. */
    public function delete(RecurringRule $rule): void
    {
        $rule->delete();
    }

    /* ================================================================
     * فحص الحساب والفئة — من Request ومن Service معًا (§6.1)
     * ================================================================ */

    /**
     * الملكية + النشاط (is_active للحساب، لا deleted_at للاثنين) +
     * مساواة العملة إن مُرّرت. فحص نوع الفئة محذوف — الفئات محايدة
     * النوع في TrackFlow (تدقيق الخطة §2/5).
     *
     * @return array{0: Account, 1: Category}
     */
    public function assertAccountAndCategoryAreUsable(
        User $user,
        int $accountId,
        int $categoryId,
        ?string $currency = null,
    ): array {
        /** @var Account|null $account */
        $account = $user->accounts()->whereKey($accountId)->first();

        if (! $account) {
            throw $this->fail('account_id', 'الحساب المحدد غير موجود أو لا يخصك.');
        }

        if (! $account->is_active) {
            throw $this->fail('account_id', 'الحساب المحدد موقوف — اختر حسابًا نشطًا.');
        }

        if ($currency !== null && $account->currency !== $currency) {
            throw $this->fail('account_id', 'عملة الالتزام يجب أن تطابق عملة الحساب ('.$account->currency.').');
        }

        /** @var Category|null $category */
        $category = Category::query()
            ->where(function (Builder $q) use ($user) {
                $q->where('user_id', $user->id)->orWhere('is_system', true);
            })
            ->whereKey($categoryId)
            ->first();

        if (! $category) {
            throw $this->fail('category_id', 'الفئة المحددة غير موجودة أو محذوفة.');
        }

        return [$account, $category];
    }

    /* ================================================================
     * ملخص الصفحة (§9) — تطبيع بلا float: حساب بالسنتات الصحيحة
     * ================================================================ */

    /**
     * @return array{items: list<array<string, mixed>>, totals: array<string, mixed>}
     */
    public function buildSummary(User $user): array
    {
        $today = CarbonImmutable::today();

        $rules = RecurringRule::forUser($user->id)
            ->with(['account:id,name,type,color_hex', 'category:id,name,icon,color_hex'])
            ->withCount(['occurrences as open_occurrences' => function (Builder $q) {
                $q->whereIn('status', [
                    RecurringOccurrence::STATUS_PENDING,
                    RecurringOccurrence::STATUS_NEEDS_REVIEW,
                ]);
            }])
            ->orderBy('is_active', 'desc')
            ->orderBy('next_due_at')
            ->get();

        $monthlyIncomeCents = 0;
        $monthlyExpenseCents = 0;
        $yearlyIncomeCents = 0;
        $yearlyExpenseCents = 0;
        $active = 0;
        $paused = 0;
        $upcoming7d = 0;

        foreach ($rules as $rule) {
            if ($rule->is_active) {
                $active++;

                if (! $rule->isEnded($today)) {
                    $cents = (int) round(((float) $rule->amount) * 100);
                    $monthlyCents = match ($rule->frequency) {
                        RecurringRule::FREQUENCY_WEEKLY => (int) round($cents * 52 / 12),
                        RecurringRule::FREQUENCY_YEARLY => (int) round($cents / 12),
                        default => $cents,
                    };
                    $yearlyCents = match ($rule->frequency) {
                        RecurringRule::FREQUENCY_WEEKLY => $cents * 52,
                        RecurringRule::FREQUENCY_MONTHLY => $cents * 12,
                        default => $cents,
                    };

                    if ($rule->type === RecurringRule::TYPE_INCOME) {
                        $monthlyIncomeCents += $monthlyCents;
                        $yearlyIncomeCents += $yearlyCents;
                    } else {
                        $monthlyExpenseCents += $monthlyCents;
                        $yearlyExpenseCents += $yearlyCents;
                    }
                }

                $due = $rule->next_due_at?->copy()->startOfDay();
                if ($due && $due->gte($today) && $due->lte($today->addDays(7))) {
                    $upcoming7d++;
                }
            } else {
                $paused++;
            }
        }

        $pendingCount = RecurringOccurrence::forUser($user->id)
            ->where('status', RecurringOccurrence::STATUS_PENDING)
            ->count();
        $needsReviewCount = RecurringOccurrence::forUser($user->id)
            ->where('status', RecurringOccurrence::STATUS_NEEDS_REVIEW)
            ->count();

        return [
            'items' => $rules->map(fn (RecurringRule $r) => $this->decorate($r, $today))->values()->all(),
            'totals' => [
                'monthly_income_total' => $this->centsToAmount($monthlyIncomeCents),
                'monthly_expense_total' => $this->centsToAmount($monthlyExpenseCents),
                'monthly_net_expected' => $this->centsToAmount($monthlyIncomeCents - $monthlyExpenseCents),
                'yearly_income_total' => $this->centsToAmount($yearlyIncomeCents),
                'yearly_expense_total' => $this->centsToAmount($yearlyExpenseCents),
                'yearly_net_expected' => $this->centsToAmount($yearlyIncomeCents - $yearlyExpenseCents),
                'active_count' => $active,
                'paused_count' => $paused,
                'upcoming_7d_count' => $upcoming7d,
                'pending_count' => $pendingCount,
                'needs_review_count' => $needsReviewCount,
            ],
        ];
    }

    /**
     * بطاقة جاهزة للواجهة — الحقول اللازمة للسطر كاملة (§11.1/5).
     *
     * @return array<string, mixed>
     */
    public function decorate(RecurringRule $r, ?CarbonImmutable $today = null): array
    {
        $today = ($today ?? CarbonImmutable::today())->startOfDay();
        $due = $r->next_due_at?->startOfDay();

        return [
            'id' => $r->id,
            'uuid' => $r->uuid,
            'name' => $r->name,
            'type' => $r->type,
            'amount' => (float) $r->amount,
            'currency' => $r->currency,
            'frequency' => $r->frequency,
            'start_date' => $r->start_date->toDateString(),
            'end_date' => $r->end_date?->toDateString(),
            'is_active' => (bool) $r->is_active,
            'auto_generate' => (bool) $r->auto_generate,
            'next_due_at' => $due?->toDateString(),
            'next_due_in_days' => $due
                ? (int) $today->diffInDays($due, false)
                : null,
            'suspended_reason' => $r->suspended_reason,
            'notes' => $r->notes,
            'status' => $r->statusKey($today),
            'open_occurrences' => (int) ($r->open_occurrences ?? 0),
            'category' => $r->category ? [
                'id' => $r->category->id,
                'name' => $r->category->name,
                'icon' => $r->category->icon,
                'color_hex' => $r->category->color_hex,
            ] : null,
            'account' => $r->account ? [
                'id' => $r->account->id,
                'name' => $r->account->name,
                'type' => $r->account->type,
                'color_hex' => $r->account->color_hex,
            ] : null,
        ];
    }

    /* ================================================================
     * معاينة «أقرب 3 مواعيد» — من PHP حصرًا (§7.2): يقتل خطر
     * ازدواجية خوارزمية JS من الجذر
     * ================================================================ */

    /**
     * @return list<string> تواريخ Y-m-d (0..count) — مرتبة، وفي
     *                    حدود end_date الشامل
     */
    public function previewDates(
        string $frequency,
        ?string $startDate,
        ?string $endDate = null,
        ?CarbonImmutable $today = null,
        int $count = 3,
    ): array {
        $today = ($today ?? CarbonImmutable::today())->startOfDay();

        $anchor = CarbonImmutable::parse($startDate ?: $today->toDateString())->startOfDay();
        $end = $endDate ? CarbonImmutable::parse($endDate)->startOfDay() : null;

        $reference = $anchor->gte($today) ? $anchor : $today;
        $current = RecurringDateCalculator::firstOccurrenceOnOrAfter(
            $anchor,
            $frequency,
            $reference,
        );

        $dates = [];
        while (count($dates) < $count) {
            if ($end && $current->gt($end)) {
                break;
            }
            $dates[] = $current->toDateString();
            $current = RecurringDateCalculator::nextOccurrenceAfter($anchor, $frequency, $current);
        }

        return $dates;
    }

    /* ================================================================
     * مقترحات التثبيت (§12) — الاكتشاف الإحصائي القائم
     * ================================================================ */

    /**
     * المصدر: منطق getRecurringExpenses القائم (يرشّح التحويلات
     * تلقائيًا — كيان Transfer لا ينشئ معاملات §2/14)، مع استبعاد
     * ما له قاعدة نشطة بنفس الاسم المطبع. الاقتراح لا ينشئ قاعدة
     * أبدًا — يفتح المودال معبأً.
     *
     * @return list<array<string, mixed>>
     */
    public function suggestions(User $user, int $limit = 5): array
    {
        $activeNames = RecurringRule::forUser($user->id)
            ->active()
            ->pluck('name')
            ->map(fn ($n) => self::normalizeName($n))
            ->filter()
            ->flip();

        return collect($this->detectRecurringCandidates($user))
            ->reject(fn ($c) => $activeNames->has(self::normalizeName($c['description'])))
            ->map(fn ($c) => [
                'name' => $c['description'],
                'amount' => round((float) $c['avg_amount'], 2),
                'frequency' => $c['frequency'],
                'category_id' => $c['category_id'],
                'occurrences' => $c['occurrences'],
                'last_seen' => $c['last_seen'],
                'reason' => 'ظهر مبلغ قريب في '.$c['occurrences'].' أشهر متتالية',
            ])
            ->take($limit)
            ->values()
            ->all();
    }

    /**
     * الاكتشاف الإحصائي: نفس الوصف + نفس المبلغ تقريبًا + ≥3 مرات،
     * بتباعد شهري (23–37 يومًا) خلال آخر 12 شهرًا.
     *
     * @return list<array<string, mixed>>
     */
    public function detectRecurringCandidates(User $user, bool $includeInactive = false): array
    {
        $transactions = $user->transactions()
            ->where('type', 'expense')
            ->whereNull('deleted_at')
            ->where('transaction_date', '>=', now()->subMonths(12))
            ->get(['description', 'amount', 'transaction_date', 'category_id'])
            ->groupBy(fn ($t) => self::normalizeName($t->description));

        $recurring = [];
        foreach ($transactions as $normalized => $group) {
            if ($group->count() < 3) {
                continue;
            }

            $dates = $group->pluck('transaction_date')->sort()->values();
            $intervals = [];
            for ($i = 1; $i < $dates->count(); $i++) {
                /* ★ Carbon 3: diffInDays($b) موقّع — التاريخ الأحدث سالب،
                 * فمتوسط الفواصل يصبح -30 ولا يمر عبر >= 23 أبدًا.
                 * القيمة المطلقة هي الفاصل الزمني الصحيح. */
                $intervals[] = abs($dates[$i]->diffInDays($dates[$i - 1]));
            }

            if (empty($intervals)) {
                continue;
            }

            $avgInterval = array_sum($intervals) / count($intervals);
            if ($avgInterval < 23 || $avgInterval > 37) {
                continue; // شهري تقريبًا فقط في v1
            }

            $avgAmount = $group->pluck('amount')->avg();
            $lastDate = $dates->last();
            $daysSinceLast = $lastDate->diffInDays(now());
            $isActive = $daysSinceLast <= 60;

            if (! $isActive && ! $includeInactive) {
                continue;
            }

            $recurring[] = [
                'description' => $group->first()->description ?? 'اشتراك',
                'avg_amount' => round($avgAmount, 2),
                'frequency' => 'monthly',
                'monthly_cost' => round($avgAmount, 2),
                'yearly_cost' => round($avgAmount * 12, 2),
                'occurrences' => $group->count(),
                'last_seen' => $lastDate->format('Y-m-d'),
                'days_since_last' => (int) $daysSinceLast,
                'is_active' => $isActive,
                'category_id' => $group->first()->category_id,
            ];
        }

        usort($recurring, fn ($a, $b) => $b['yearly_cost'] <=> $a['yearly_cost']);

        return $recurring;
    }

    /** تطبيع الاسم للمقارنة (إزالة الأرقام والمسافات الزائدة). */
    public static function normalizeName(?string $desc): string
    {
        if (! $desc) {
            return '';
        }

        return trim((string) preg_replace('/\d+|\s+/', ' ', mb_strtolower($desc)));
    }

    /* ================================================================
     * مساعدات
     * ================================================================ */

    /** قرّب مرة واحدة في النهاية (§9) — مجموع السنتات → MAD. */
    private function centsToAmount(int $cents): float
    {
        return round($cents / 100, 2);
    }

    private function fail(string $field, string $message): ValidationException
    {
        return ValidationException::withMessages([$field => $message]);
    }
}
