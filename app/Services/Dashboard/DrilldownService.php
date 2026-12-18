<?php

namespace App\Services\Dashboard;

use App\Models\User;
use App\Support\DateRangeResolver;
use Illuminate\Support\Carbon;

/**
 * خدمة نزول التفاصيل (drill-down) للداشبورد.
 *
 * المبدأ: كل رقم يظهر في مخططات الداشبورد يجب أن يكون قابلًا للتفكيك
 * إلى المعاملات الفعلية التي كوّنته. هذه الخدمة تجيب على سؤال واحد:
 * «ما المعاملات التي تصنع هذا الرقم؟»
 *
 * أنماط الاستعلام المدعومة (تُدمج مع نطاق فترة الداشبورد الحالي):
 * - date:     يوم محدد (نقطة مخطط التدفق / خلية خريطة الحرارة)
 * - category: فئة محددة (شريحة الدونات / شريط الترتيب)
 * - account:  حساب محدد (عمود مخطط الحسابات)
 */
class DrilldownService
{
    /**
     * جلب المعاملات المطابقة لسياق النقر داخل فترة الداشبورد.
     *
     * لا نعتمد على from/to من الواجهة مباشرة بل نعيد اشتقاقهما من
     * نفس resolveWithMeta — الفترة المعروضة في المخططات هي المرجع الوحيد.
     */
    public function transactions(
        User $user,
        array $filters,
        ?string $range = null,
        ?string $from = null,
        ?string $to = null
    ): array {
        $range = in_array($range, DateRangeResolver::RANGES, true)
            ? $range
            : 'month';

        $meta = DateRangeResolver::resolveWithMeta($range, $from, $to);

        $since = $meta['since']->copy()->startOfDay();
        $until = $meta['until']->copy()->endOfDay();

        /* النقر على يوم واحد يضيّق النطاق إلى ذلك اليوم */
        $dayClicked = ! empty($filters['date']);
        if ($dayClicked) {
            $day = Carbon::parse($filters['date']);

            $since = $day->copy()->startOfDay();
            $until = $day->copy()->endOfDay();
        }

        $query = $user->transactions()
            ->with([
                'category' => fn ($q) => $q->withTrashed(),
                'account' => fn ($q) => $q->withTrashed(),
            ])
            ->whereBetween('transaction_date', [$since, $until])
            /* يوم منقور = قصة اليوم زمنيًا من الصباح؛ نطاق أوسع =
               الأحدث أولًا، فالـ limit(100) يُبقي الأحدث لا الأقدم */
            ->when(
                $dayClicked,
                fn ($q) => $q->orderBy('transaction_date'),
                fn ($q) => $q->orderByDesc('transaction_date')
            );

        if (! empty($filters['category'])) {
            /* null فعلية = «غير مصنف» في المخططات؛ نطابقها كما هي */
            $query->where(
                'category_id',
                $filters['category'] === 'none'
                    ? null
                    : (int) $filters['category']
            );
        }

        if (! empty($filters['account'])) {
            $query->where('account_id', (int) $filters['account']);
        }

        /* الفئة والحساب معطيان من مخططات المصروف تحديدًا — نظهر المصروف افتراضيًا،
           إلا إن نقر المستخدم يومًا (قد يحمل دخلاً ومصروفًا معًا فنعرض الكل) */
        $typeOnly = empty($filters['date']) && ! empty($filters['type'])
            ? $filters['type']
            : null;

        if ($typeOnly) {
            $query->where('type', $typeOnly);
        }

        $rows = $query->limit(100)->get();

        $income = (float) $rows->where('type', 'income')->sum('amount');
        $expense = (float) $rows->where('type', 'expense')->sum('amount');

        return [
            'meta' => [
                'count' => $rows->count(),
                'income' => round($income, 2),
                'expense' => round($expense, 2),
                'total' => round($income - $expense, 2),
                'date' => $filters['date'] ?? null,
                'period_label' => $meta['period_label'],
                'range' => $meta['range'],
                'from' => $since->format('Y-m-d'),
                'to' => $until->format('Y-m-d'),
            ],
            'transactions' => $rows->map(fn ($t) => $this->present($t))->all(),
        ];
    }

    /**
     * نفس تشكيلة الصف المستخدمة في «آخر العمليات» — هوية موحدة للبطاقة.
     */
    protected function present($t): array
    {
        return [
            'id' => $t->id,
            'description' => $t->description,
            'type' => $t->type,
            'account' => $t->account?->name ?? '—',
            'category' => $t->category?->name ?? 'غير مصنف',
            'category_color' => $t->category?->color_hex ?? '#5a8068',
            'date' => $t->transaction_date?->format('d/m/Y'),
            'time' => $t->transaction_date?->format('H:i'),
            'payment_method' => $t->payment_method,
            'amount' => round((float) $t->amount, 2),
        ];
    }
}
