<?php

namespace App\Services;

use App\Models\FinancialGoal;
use App\Models\User;
use Illuminate\Support\Collection;

/**
 * ★ خدمة الأهداف المالية — نفس نمط BudgetService:
 * تبني ملخص الصفحة (النسبة/الوضع/الإيقاع) وتدير الإيداع والإكمال.
 */
class GoalService
{
    /**
     * بطاقات الأهداف مرتبة: النشطة أولًا (الأقرب موعدًا نهائيًا أولًا)،
     * ثم المكتملة (الأحدث إكمالًا أولًا).
     *
     * @return array{
     *   items: list<array<string, mixed>>,
     *   totals: array{count:int, active:int, completed:int, total_target:float, total_saved:float, overall_pct:float}
     * }
     */
    public function buildSummary(User $user): array
    {
        // NULLs-first افتراضيًا في SQLite/MySQL: نعكسه صراحةً بـ IS NULL
        // حتى يعمل الترتيب نفسه على MySQL وPostgres (فيهما NULLs آخرًا).
        $goals = FinancialGoal::forUser($user->id)
            ->with('account:id,uuid,name,type,color_hex')
            ->orderByRaw('completed_at IS NOT NULL ASC') // النشطة (completed_at=NULL) أولًا
            ->orderByRaw('deadline IS NULL ASC') // ذوو الموعد قبل "بلا موعد"
            ->orderBy('deadline') // الأقرب موعدًا أولًا
            ->orderByDesc('completed_at') // المكتملة: الأحدث إكمالًا أولًا
            ->get();

        $items = $goals->map(fn (FinancialGoal $g) => $this->decorate($g))->values();

        $count = $goals->count();
        $completed = $goals->filter(fn ($g) => $g->completed_at !== null)->count();
        $totalTarget = (float) $goals->sum('target_amount');
        $totalSaved = (float) $goals->sum('saved_amount');

        return [
            'items' => $items,
            'totals' => [
                'count' => $count,
                'active' => $count - $completed,
                'completed' => $completed,
                'total_target' => round($totalTarget, 2),
                'total_saved' => round($totalSaved, 2),
                'overall_pct' => $totalTarget > 0
                    ? round(min($totalSaved / $totalTarget, 1) * 100, 1)
                    : 0.0,
            ],
        ];
    }

    /**
     * إضافة إيداع لهدف — تكتمل تلقائيًا عند بلوغ/تجاوز المبلغ المستهدف.
     */
    public function contribute(FinancialGoal $goal, float $amount): FinancialGoal
    {
        $saved = (float) $goal->saved_amount + $amount;
        $target = (float) $goal->target_amount;

        $goal->saved_amount = $saved;
        $goal->completed_at = $goal->completed_at ?? ($saved >= $target ? now() : null);
        $goal->save();

        return $goal->refresh();
    }

    /**
     * تحويل نموذج الهدف إلى بطاقة جاهزة للواجهة.
     *
     * @return array<string, mixed>
     */
    public function decorate(FinancialGoal $g): array
    {
        return [
            'id' => $g->id,
            'uuid' => $g->uuid,
            'name' => $g->name,
            'notes' => $g->notes,
            'color' => $g->color_hex ?: '#22d3aa',
            'target_amount' => (float) $g->target_amount,
            'saved_amount' => (float) $g->saved_amount,
            'remaining' => $g->remaining(),
            'pct' => $g->progressPct(),
            'days_left' => $g->daysLeft(),
            'deadline' => $g->deadline?->format('Y-m-d'),
            'required_pace' => $g->requiredMonthlyPace(),
            'status' => $g->statusKey(),
            'completed_at' => $g->completed_at?->format('Y-m-d'),
            'account' => $g->account
                ? ['id' => $g->account->id, 'name' => $g->account->name, 'type' => $g->account->type, 'color_hex' => $g->account->color_hex]
                : null,
        ];
    }
}
