<?php

namespace Tests\Feature;

use App\Models\Account;
use App\Models\Category;
use App\Models\RecurringOccurrence;
use App\Models\RecurringRule;
use App\Models\User;
use App\Services\RecurringOccurrenceService;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Tests\TestCase;

/**
 * ★ اختبارات CRUD الالتزامات المتكررة عبر المسارات + العزل بين
 * المستخدمين (قواعد واستحقاقات) + سياسات التعديل (خطة v3 §14.2).
 */
class RecurringRuleCrudTest extends TestCase
{
    use RefreshDatabase;

    protected User $user;
    protected Account $account;
    protected Category $category;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();

        $this->user = User::factory()->create();
        $this->account = Account::factory()->create(['user_id' => $this->user->id]);
        $this->category = Category::factory()->create(['user_id' => $this->user->id]);
    }

    private function payload(array $overrides = []): array
    {
        return array_merge([
            'name' => 'كراء المنزل',
            'type' => 'expense',
            'amount' => 2500,
            'account_id' => $this->account->id,
            'category_id' => $this->category->id,
            'frequency' => 'monthly',
            'start_date' => '2027-01-01',
            'end_date' => null,
            'auto_generate' => true,
            'notes' => null,
        ], $overrides);
    }

    private function rule(array $overrides = []): RecurringRule
    {
        return RecurringRule::factory()->rent()->create(array_merge([
            'user_id' => $this->user->id,
            'account_id' => $this->account->id,
            'category_id' => $this->category->id,
        ], $overrides));
    }

    /* ================= الصفحة ================= */

    public function test_index_requires_authentication(): void
    {
        $res = $this->get(route('recurring.index'));

        $res->assertRedirect(route('login'));
    }

    public function test_index_renders_page_with_props(): void
    {
        $this->rule();

        $res = $this->actingAs($this->user)->get(route('recurring.index'));

        $res->assertOk();
        $res->assertInertia(fn ($page) => $page
            ->component('Recurring')
            ->has('rules', 1)
            ->has('totals')
            ->has('occurrences')
            ->has('accounts')
            ->has('categories')
            ->has('suggestions')
            /* JSON يطبّع 2500.0 إلى int — مطابقة رقمية صريحة */
            ->where('totals.monthly_expense_total', fn ($v) => abs((float) $v - 2500.0) < 0.001));
    }

    /* ================= الإنشاء ================= */

    public function test_store_creates_rule_with_next_due_equal_to_start_date(): void
    {
        $res = $this->actingAs($this->user)->post(route('recurring.store'), $this->payload());

        $res->assertRedirect();
        $this->assertDatabaseHas('recurring_rules', [
            'user_id' => $this->user->id,
            'name' => 'كراء المنزل',
            'next_due_at' => '2027-01-01',
            'currency' => $this->account->currency, // مشتقة من الحساب لا من العميل
        ]);
    }

    public function test_store_allows_past_start_date_per_policy(): void
    {
        $res = $this->actingAs($this->user)->post(route('recurring.store'), $this->payload([
            'start_date' => '2026-11-05',
        ]));

        $res->assertRedirect();
        $this->assertDatabaseHas('recurring_rules', [
            'start_date' => '2026-11-05',
            'next_due_at' => '2026-11-05', // حرفيًا — الفائت يذهب لمسار D6
        ]);
    }

    public function test_store_rejects_foreign_account(): void
    {
        $other = User::factory()->create();
        $otherAccount = Account::factory()->create(['user_id' => $other->id]);

        $res = $this->actingAs($this->user)->post(route('recurring.store'), $this->payload([
            'account_id' => $otherAccount->id,
        ]));

        $res->assertSessionHasErrors('account_id');
        $this->assertDatabaseCount('recurring_rules', 0);
    }

    public function test_store_rejects_inactive_account(): void
    {
        $this->account->update(['is_active' => false]);

        $res = $this->actingAs($this->user)->post(route('recurring.store'), $this->payload());

        $res->assertSessionHasErrors('account_id');
        $this->assertDatabaseCount('recurring_rules', 0);
    }

    public function test_store_rejects_deleted_category(): void
    {
        $this->category->delete();

        $res = $this->actingAs($this->user)->post(route('recurring.store'), $this->payload());

        $res->assertSessionHasErrors('category_id');
        $this->assertDatabaseCount('recurring_rules', 0);
    }

    public function test_store_rejects_end_date_before_start_date(): void
    {
        $res = $this->actingAs($this->user)->post(route('recurring.store'), $this->payload([
            'start_date' => '2027-03-01',
            'end_date' => '2027-02-01',
        ]));

        $res->assertSessionHasErrors('end_date');
        $this->assertDatabaseCount('recurring_rules', 0);
    }

    public function test_store_accepts_system_category(): void
    {
        $systemCategory = Category::factory()->create(['is_system' => true, 'user_id' => null]);

        $res = $this->actingAs($this->user)->post(route('recurring.store'), $this->payload([
            'category_id' => $systemCategory->id,
        ]));

        $res->assertRedirect();
        $this->assertDatabaseHas('recurring_rules', ['category_id' => $systemCategory->id]);
    }

    public function test_store_allows_single_occurrence_when_end_equals_start(): void
    {
        $res = $this->actingAs($this->user)->post(route('recurring.store'), $this->payload([
            'start_date' => '2027-03-01',
            'end_date' => '2027-03-01',
        ]));

        $res->assertRedirect();
        $this->assertDatabaseHas('recurring_rules', ['end_date' => '2027-03-01']);
    }

    /* ================= التعديل — سياسات §6.1 ================= */

    public function test_update_changes_amount_without_touching_next_due(): void
    {
        $rule = $this->rule();

        $res = $this->actingAs($this->user)->put(route('recurring.update', $rule->uuid), $this->payload([
            'amount' => 3000,
        ]));

        $res->assertRedirect();
        $this->assertDatabaseHas('recurring_rules', [
            'id' => $rule->id,
            'amount' => 3000,
            'next_due_at' => '2027-01-01', // الجدولة لم تتغير
        ]);
    }

    public function test_update_schedule_is_blocked_while_open_occurrences_exist(): void
    {
        $rule = $this->rule(['auto_generate' => false]);

        // استحقاق pending مفتوح
        app(RecurringOccurrenceService::class)->generateDue(CarbonImmutable::parse('2027-01-01'));
        $this->assertSame(1, RecurringOccurrence::count());

        $res = $this->actingAs($this->user)->put(route('recurring.update', $rule->uuid), $this->payload([
            'frequency' => 'weekly',
        ]));

        $res->assertSessionHasErrors('frequency');
        $this->assertDatabaseHas('recurring_rules', [
            'id' => $rule->id,
            'frequency' => 'monthly', // لم تتغير
        ]);
    }

    public function test_update_schedule_recomputes_next_due_after_resolving_occurrences(): void
    {
        $rule = $this->rule();

        // لا استحقاقات مفتوحة → تغيير الجدولة مسموح ويعيد الحساب من المرساة الجديدة
        $res = $this->actingAs($this->user)->put(route('recurring.update', $rule->uuid), $this->payload([
            'frequency' => 'weekly',
            'start_date' => '2027-02-10',
        ]));

        $res->assertRedirect();
        $this->assertDatabaseHas('recurring_rules', [
            'id' => $rule->id,
            'frequency' => 'weekly',
            'start_date' => '2027-02-10',
            'next_due_at' => '2027-02-10', // من المرساة الجديدة حرفيًا
        ]);
    }

    public function test_update_rejects_foreign_account(): void
    {
        $rule = $this->rule();
        $other = User::factory()->create();
        $otherAccount = Account::factory()->create(['user_id' => $other->id]);

        $res = $this->actingAs($this->user)->put(route('recurring.update', $rule->uuid), $this->payload([
            'account_id' => $otherAccount->id,
        ]));

        $res->assertSessionHasErrors('account_id');
        $this->assertDatabaseHas('recurring_rules', [
            'id' => $rule->id,
            'account_id' => $this->account->id,
        ]);
    }

    /* ================= إيقاف / استئناف (D3) ================= */

    public function test_toggle_pauses_and_resumes(): void
    {
        $rule = $this->rule();

        $this->actingAs($this->user)->post(route('recurring.toggle', $rule->uuid));
        $this->assertDatabaseHas('recurring_rules', ['id' => $rule->id, 'is_active' => false]);

        $this->actingAs($this->user)->post(route('recurring.toggle', $rule->uuid));
        $this->assertDatabaseHas('recurring_rules', [
            'id' => $rule->id,
            'is_active' => true,
            'suspended_reason' => null,
        ]);
    }

    public function test_toggle_resume_is_refused_when_account_is_inactive(): void
    {
        $rule = $this->rule();
        $rule->update(['is_active' => false]);
        $this->account->update(['is_active' => false]);

        $res = $this->actingAs($this->user)->post(route('recurring.toggle', $rule->uuid));

        $res->assertRedirect();
        $this->assertDatabaseHas('recurring_rules', ['id' => $rule->id, 'is_active' => false]);
    }

    /* ================= الحذف الناعم ================= */

    public function test_destroy_soft_deletes_rule_and_keeps_history(): void
    {
        $rule = $this->rule(['auto_generate' => false]);
        app(RecurringOccurrenceService::class)->generateDue(CarbonImmutable::parse('2027-01-01'));

        $res = $this->actingAs($this->user)->delete(route('recurring.destroy', $rule->uuid));

        $res->assertRedirect();
        $this->assertSoftDeleted('recurring_rules', ['id' => $rule->id]);

        // سجل الاستحقاقات يبقى — التاريخ لا يُمحى
        $this->assertSame(1, RecurringOccurrence::count());
    }

    /* ================= العزل — قواعد واستحقاقات (403) ================= */

    public function test_isolation_user_cannot_update_foreign_rule(): void
    {
        $rule = $this->rule();
        $intruder = User::factory()->create();

        /* ★ المتسلل له حساب/فئة صالحان (يمر التحقق) — لكن Policy يرفض:
         * التحقق من المدخلات لا يغني عن عزل الملكية أبدًا. */
        $intruderAccount = Account::factory()->create(['user_id' => $intruder->id]);
        $intruderCategory = Category::factory()->create(['user_id' => $intruder->id]);

        $res = $this->actingAs($intruder)->put(route('recurring.update', $rule->uuid), $this->payload([
            'name' => 'سرقة',
            'account_id' => $intruderAccount->id,
            'category_id' => $intruderCategory->id,
        ]));

        $res->assertForbidden();
        $this->assertDatabaseHas('recurring_rules', ['id' => $rule->id, 'name' => 'كراء المنزل']);
    }

    public function test_isolation_user_cannot_delete_or_toggle_foreign_rule(): void
    {
        $rule = $this->rule();
        $intruder = User::factory()->create();

        $this->actingAs($intruder)->delete(route('recurring.destroy', $rule->uuid))->assertForbidden();
        $this->actingAs($intruder)->post(route('recurring.toggle', $rule->uuid))->assertForbidden();

        $this->assertDatabaseHas('recurring_rules', ['id' => $rule->id, 'is_active' => true]);
    }

    public function test_isolation_user_cannot_approve_or_skip_foreign_occurrence(): void
    {
        $rule = $this->rule(['auto_generate' => false]);
        app(RecurringOccurrenceService::class)->generateDue(CarbonImmutable::parse('2027-01-01'));

        $occ = RecurringOccurrence::first();
        $intruder = User::factory()->create();

        $this->actingAs($intruder)->post(route('recurring-occurrences.approve', $occ->id))->assertForbidden();
        $this->actingAs($intruder)->post(route('recurring-occurrences.skip', $occ->id))->assertForbidden();

        // لا معاملة ولا تغيير حالة
        $this->assertSame(0, \App\Models\Transaction::count());
        $this->assertSame('pending', $occ->fresh()->status);
    }

    /* ================= حماية الفئات (خلل §16 المعالج) ================= */

    public function test_category_with_active_rule_cannot_be_deleted(): void
    {
        $this->rule(); // قاعدة نشطة على الفئة

        $res = $this->actingAs($this->user)->delete(route('categories.destroy', $this->category->id));

        $res->assertRedirect();
        $this->assertDatabaseHas('categories', ['id' => $this->category->id, 'deleted_at' => null]);
    }

    public function test_category_with_paused_rule_can_be_deleted(): void
    {
        $this->rule(['is_active' => false]); // قاعدة موقوفة — الحذف مسموح

        $res = $this->actingAs($this->user)->delete(route('categories.destroy', $this->category->id));

        $res->assertRedirect();
        $this->assertSoftDeleted('categories', ['id' => $this->category->id]);
    }

    public function test_category_with_transactions_is_not_soft_deleted_despite_message(): void
    {
        // ★ هذا الاختبار يفشل على الشيفرة القديمة (الحذف قبل الفحص)
        \App\Models\Transaction::create([
            'user_id' => $this->user->id,
            'account_id' => $this->account->id,
            'category_id' => $this->category->id,
            'type' => 'expense',
            'amount' => 100,
            'transaction_date' => now()->format('Y-m-d H:i:s'),
        ]);

        $res = $this->actingAs($this->user)->delete(route('categories.destroy', $this->category->id));

        $res->assertRedirect();
        // الفئة ما زالت موجودة فعليًا — لا حذف ناعم رغم رسالة «لا يمكن»
        $this->assertDatabaseHas('categories', ['id' => $this->category->id, 'deleted_at' => null]);
    }

    /* ================= الموافقة على استحقاق مولد — رفض مهذب ================= */

    public function test_approving_generated_occurrence_via_http_is_refused_politely(): void
    {
        $rule = $this->rule(['auto_generate' => false]);
        app(RecurringOccurrenceService::class)->generateDue(CarbonImmutable::parse('2027-01-01'));
        $occ = RecurringOccurrence::first();

        $this->actingAs($this->user)->post(route('recurring-occurrences.approve', $occ->id));
        $this->assertSame('generated', $occ->fresh()->status);

        // الموافقة مرتًا: لا معاملة ثانية ولا حالة مضللة
        $second = $this->actingAs($this->user)->post(route('recurring-occurrences.approve', $occ->id));

        $second->assertRedirect();
        $this->assertSame(1, \App\Models\Transaction::count());
        $this->assertSame('generated', $occ->fresh()->status);
    }

    /* ================= المعاينة (preview من الخادم) ================= */

    public function test_preview_returns_next_three_dates_from_php(): void
    {
        $res = $this->actingAs($this->user)->post(route('recurring.preview'), [
            'frequency' => 'monthly',
            'start_date' => '2027-01-31',
            'end_date' => null,
        ]);

        $res->assertOk();
        $this->assertSame([
            '2027-01-31',
            '2027-02-28',
            '2027-03-31',
        ], $res->json('dates'));
    }

    public function test_preview_respects_end_date_bound(): void
    {
        $res = $this->actingAs($this->user)->post(route('recurring.preview'), [
            'frequency' => 'monthly',
            'start_date' => '2027-03-01',
            'end_date' => '2027-03-01',
        ]);

        $res->assertOk();
        $this->assertSame(['2027-03-01'], $res->json('dates'));
    }

    public function test_preview_requires_authentication(): void
    {
        $this->post(route('recurring.preview'), ['frequency' => 'monthly'])
            ->assertRedirect(route('login'));
    }
}
