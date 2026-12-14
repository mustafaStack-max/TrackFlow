<?php

namespace Tests\Unit;

use App\Models\FinancialGoal;
use App\Models\User;
use App\Services\GoalService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/**
 * ★ اختبارات منطق الأهداف: النِسب، الوضع، الإيقاع، الإيداع والإكمال التلقائي.
 */
class GoalServiceTest extends TestCase
{
    use RefreshDatabase;

    protected GoalService $service;

    protected function setUp(): void
    {
        parent::setUp();
        $this->service = new GoalService;
    }

    public function test_progress_pct_caps_at_100(): void
    {
        $g = FinancialGoal::factory()->make([
            'target_amount' => 1000,
            'saved_amount' => 1500,
        ]);

        $this->assertSame(100.0, $g->progressPct());
    }

    public function test_progress_pct_zero_target(): void
    {
        $g = FinancialGoal::factory()->make([
            'target_amount' => 0,
            'saved_amount' => 500,
        ]);

        $this->assertSame(0.0, $g->progressPct());
    }

    public function test_remaining_never_negative(): void
    {
        $g = FinancialGoal::factory()->make([
            'target_amount' => 500,
            'saved_amount' => 800,
        ]);

        $this->assertSame(0.0, $g->remaining());
    }

    public function test_status_completed_when_completed_at_set(): void
    {
        $g = FinancialGoal::factory()->make(['completed_at' => now()]);

        $this->assertSame('completed', $g->statusKey());
    }

    public function test_status_overdue_when_deadline_passed_and_not_completed(): void
    {
        $g = FinancialGoal::factory()->make([
            'completed_at' => null,
            'deadline' => now()->subDays(5),
        ]);

        $this->assertSame('overdue', $g->statusKey());
    }

    public function test_status_on_track_without_deadline(): void
    {
        $g = FinancialGoal::factory()->make([
            'completed_at' => null,
            'deadline' => null,
        ]);

        $this->assertSame('on_track', $g->statusKey());
    }

    public function test_required_pace_null_without_deadline(): void
    {
        $g = FinancialGoal::factory()->make([
            'deadline' => null,
            'target_amount' => 10000,
            'saved_amount' => 2000,
        ]);

        $this->assertNull($g->requiredMonthlyPace());
    }

    public function test_required_pace_divides_remaining_over_months(): void
    {
        // موعد بعد 60 يومًا → شهران؛ متبقٍ 8000 → 4000/شهر
        $g = FinancialGoal::factory()->make([
            'target_amount' => 10000,
            'saved_amount' => 2000,
            'deadline' => now()->addDays(60),
        ]);

        $pace = $g->requiredMonthlyPace();
        $this->assertNotNull($pace);
        // تقريب ceil لليوم قد يجعلها 59-61 يومًا؛ نقبل 3900-4100
        $this->assertGreaterThan(3900, $pace);
        $this->assertLessThan(4100, $pace);
    }

    public function test_contribute_adds_amount_and_completes_goal(): void
    {
        $user = User::factory()->create();
        $g = FinancialGoal::factory()->create([
            'user_id' => $user->id,
            'target_amount' => 1000,
            'saved_amount' => 600,
        ]);

        $this->service->contribute($g, 500);

        $this->assertSame(1100.0, (float) $g->refresh()->saved_amount);
        $this->assertNotNull($g->refresh()->completed_at);
    }

    public function test_contribute_below_target_keeps_goal_open(): void
    {
        $user = User::factory()->create();
        $g = FinancialGoal::factory()->create([
            'user_id' => $user->id,
            'target_amount' => 1000,
            'saved_amount' => 200,
        ]);

        $this->service->contribute($g, 300);

        $this->assertSame(500.0, (float) $g->refresh()->saved_amount);
        $this->assertNull($g->refresh()->completed_at);
    }

    public function test_decorate_includes_card_fields(): void
    {
        $user = User::factory()->create();
        $g = FinancialGoal::factory()->create([
            'user_id' => $user->id,
            'target_amount' => 1000,
            'saved_amount' => 400,
        ]);

        $card = $this->service->decorate($g->refresh());

        $this->assertSame(40.0, $card['pct']);
        $this->assertSame(600.0, $card['remaining']);
        $this->assertArrayHasKey('status', $card);
        $this->assertArrayHasKey('days_left', $card);
        $this->assertArrayHasKey('uuid', $card);
    }

    public function test_build_summary_totals_are_correct(): void
    {
        $user = User::factory()->create();
        FinancialGoal::factory()->count(2)->create([
            'user_id' => $user->id,
            'target_amount' => 5000,
            'saved_amount' => 1000,
        ]);
        FinancialGoal::factory()->completed()->create([
            'user_id' => $user->id,
            'target_amount' => 3000,
            'saved_amount' => 3000,
        ]);

        $summary = $this->service->buildSummary($user);

        $this->assertSame(3, $summary['totals']['count']);
        $this->assertSame(1, $summary['totals']['completed']);
        $this->assertSame(2, $summary['totals']['active']);
        $this->assertSame(13000.0, $summary['totals']['total_target']);
        $this->assertSame(5000.0, $summary['totals']['total_saved']);
        // 5000/13000 = 38.5%
        $this->assertSame(38.5, $summary['totals']['overall_pct']);
    }
}
