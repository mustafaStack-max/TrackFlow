<?php

namespace Tests\Feature;

use App\Models\FinancialGoal;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/**
 * ★ اختبارات CRUD الأهداف عبر المسارات + حماية العزل بين المستخدمين.
 */
class GoalCrudTest extends TestCase
{
    use RefreshDatabase;

    public function test_index_requires_authentication(): void
    {
        $res = $this->get(route('goals.index'));

        $res->assertRedirect(route('login'));
    }

    public function test_index_renders_page_with_goals(): void
    {
        $user = User::factory()->create();
        FinancialGoal::factory()->count(2)->create(['user_id' => $user->id]);

        $res = $this->actingAs($user)->get(route('goals.index'));

        $res->assertOk();
        $res->assertInertia(fn ($page) => $page
            ->component('Goals')
            ->has('goals', 2)
            ->has('totals')
            ->has('accounts'));
    }

    public function test_store_creates_goal(): void
    {
        $user = User::factory()->create();

        $res = $this->actingAs($user)->post(route('goals.store'), [
            'name' => 'صندوق الطوارئ',
            'target_amount' => 30000,
            'saved_amount' => 5000,
            'deadline' => now()->addMonths(6)->format('Y-m-d'),
            'color_hex' => '#22d3aa',
            'notes' => 'هدف سلامة مالية',
        ]);

        $res->assertRedirect();
        $this->assertDatabaseHas('financial_goals', [
            'user_id' => $user->id,
            'name' => 'صندوق الطوارئ',
            'target_amount' => 30000,
            'saved_amount' => 5000,
        ]);
    }

    public function test_store_creates_completed_goal_when_saved_covers_target(): void
    {
        $user = User::factory()->create();

        $this->actingAs($user)->post(route('goals.store'), [
            'name' => 'هدف مكتمل مسبقًا',
            'target_amount' => 1000,
            'saved_amount' => 1500,
        ]);

        $this->assertDatabaseHas('financial_goals', [
            'user_id' => $user->id,
            'name' => 'هدف مكتمل مسبقًا',
            'completed_at' => now()->format('Y-m-d H:i:s'),
        ]);
    }

    public function test_store_rejects_past_deadline(): void
    {
        $user = User::factory()->create();

        $res = $this->actingAs($user)->post(route('goals.store'), [
            'name' => 'هدف فاشل',
            'target_amount' => 1000,
            'deadline' => now()->subDays(3)->format('Y-m-d'),
        ]);

        $res->assertSessionHasErrors('deadline');
        $this->assertDatabaseCount('financial_goals', 0);
    }

    public function test_store_rejects_invalid_target(): void
    {
        $user = User::factory()->create();

        $res = $this->actingAs($user)->post(route('goals.store'), [
            'name' => 'هدف فاشل',
            'target_amount' => 0,
        ]);

        $res->assertSessionHasErrors('target_amount');
        $this->assertDatabaseCount('financial_goals', 0);
    }

    public function test_store_rejects_foreign_account(): void
    {
        $user = User::factory()->create();
        $other = User::factory()->create();
        $otherAccount = \App\Models\Account::factory()->create(['user_id' => $other->id]);

        $res = $this->actingAs($user)->post(route('goals.store'), [
            'name' => 'هدف بحساب غيري',
            'target_amount' => 1000,
            'account_id' => $otherAccount->id,
        ]);

        $res->assertSessionHasErrors('account_id');
        $this->assertDatabaseCount('financial_goals', 0);
    }

    public function test_update_modifies_goal(): void
    {
        $user = User::factory()->create();
        $goal = FinancialGoal::factory()->create(['user_id' => $user->id]);

        $res = $this->actingAs($user)->put(route('goals.update', $goal->uuid), [
            'name' => 'هدف معدّل',
            'target_amount' => 9000,
            'saved_amount' => 3000,
        ]);

        $res->assertRedirect();
        $this->assertDatabaseHas('financial_goals', [
            'id' => $goal->id,
            'name' => 'هدف معدّل',
            'target_amount' => 9000,
        ]);
    }

    public function test_update_can_reopen_completed_goal(): void
    {
        $user = User::factory()->create();
        $goal = FinancialGoal::factory()->completed()->create([
            'user_id' => $user->id,
            'target_amount' => 1000,
            'saved_amount' => 1000,
        ]);

        $this->actingAs($user)->put(route('goals.update', $goal->uuid), [
            'name' => $goal->name,
            'target_amount' => 2000,
            'saved_amount' => 1000,
        ]);

        $this->assertDatabaseHas('financial_goals', [
            'id' => $goal->id,
            'target_amount' => 2000,
            'completed_at' => null,
        ]);
    }

    public function test_contribute_adds_amount_and_completes(): void
    {
        $user = User::factory()->create();
        $goal = FinancialGoal::factory()->create([
            'user_id' => $user->id,
            'target_amount' => 1000,
            'saved_amount' => 700,
        ]);

        $res = $this->actingAs($user)->post(route('goals.contribute', $goal->uuid), [
            'amount' => 300,
        ]);

        $res->assertRedirect();
        $this->assertDatabaseHas('financial_goals', [
            'id' => $goal->id,
            'saved_amount' => 1000,
            'completed_at' => now()->format('Y-m-d H:i:s'),
        ]);
    }

    public function test_contribute_rejects_completed_goal(): void
    {
        $user = User::factory()->create();
        $goal = FinancialGoal::factory()->completed()->create([
            'user_id' => $user->id,
            'target_amount' => 1000,
            'saved_amount' => 1000,
        ]);

        $res = $this->actingAs($user)->post(route('goals.contribute', $goal->uuid), [
            'amount' => 100,
        ]);

        $res->assertSessionHasErrors('amount');
        // المبلغ لم يتغير
        $this->assertSame(1000.0, (float) $goal->refresh()->saved_amount);
    }

    public function test_contribute_rejects_zero_amount(): void
    {
        $user = User::factory()->create();
        $goal = FinancialGoal::factory()->create(['user_id' => $user->id]);

        $res = $this->actingAs($user)->post(route('goals.contribute', $goal->uuid), [
            'amount' => 0,
        ]);

        $res->assertSessionHasErrors('amount');
    }

    public function test_destroy_soft_deletes_goal(): void
    {
        $user = User::factory()->create();
        $goal = FinancialGoal::factory()->create(['user_id' => $user->id]);

        $res = $this->actingAs($user)->delete(route('goals.destroy', $goal->uuid));

        $res->assertRedirect();
        $this->assertSoftDeleted('financial_goals', ['id' => $goal->id]);
    }

    public function test_isolation_user_cannot_update_foreign_goal(): void
    {
        $owner = User::factory()->create();
        $intruder = User::factory()->create();
        $goal = FinancialGoal::factory()->create(['user_id' => $owner->id]);

        $res = $this->actingAs($intruder)->put(route('goals.update', $goal->uuid), [
            'name' => 'سرقة',
            'target_amount' => 1,
            'saved_amount' => 0,
        ]);

        $res->assertForbidden();
        $this->assertDatabaseHas('financial_goals', [
            'id' => $goal->id,
            'name' => $goal->name,
        ]);
    }

    public function test_isolation_user_cannot_delete_foreign_goal(): void
    {
        $owner = User::factory()->create();
        $intruder = User::factory()->create();
        $goal = FinancialGoal::factory()->create(['user_id' => $owner->id]);

        $res = $this->actingAs($intruder)->delete(route('goals.destroy', $goal->uuid));

        $res->assertForbidden();
        $this->assertDatabaseHas('financial_goals', ['id' => $goal->id]);
    }

    public function test_isolation_user_cannot_contribute_foreign_goal(): void
    {
        $owner = User::factory()->create();
        $intruder = User::factory()->create();
        $goal = FinancialGoal::factory()->create([
            'user_id' => $owner->id,
            'target_amount' => 1000,
            'saved_amount' => 0,
        ]);

        $res = $this->actingAs($intruder)->post(route('goals.contribute', $goal->uuid), [
            'amount' => 500,
        ]);

        $res->assertForbidden();
        $this->assertSame(0.0, (float) $goal->refresh()->saved_amount);
    }
}
