<?php

namespace Tests\Feature;

use App\Models\Account;
use App\Models\Budget;
use App\Models\Category;
use App\Models\RecurringOccurrence;
use App\Models\RecurringRule;
use App\Models\Transaction;
use App\Models\User;
use App\Notifications\RecurringTransaction;
use App\Services\RecurringOccurrenceService;
use App\Services\RecurringRuleService;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Tests\TestCase;

/**
 * ★ اختبارات محرك التوليد (خطة v3 §14.3) — بوقت مجمّد --date.
 *
 * التراكب الذهبي (§14.3 الأخير): معاملة مولدة على فئة عليها ميزانية
 * تطلق تنبيه الميزانية عبر TransactionChanged.
 */
class RecurringGenerationTest extends TestCase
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
        $this->account = Account::factory()->create(['user_id' => $this->user->id, 'balance' => 10000]);
        $this->category = Category::factory()->create(['user_id' => $this->user->id]);
    }

    private function rule(array $overrides = []): RecurringRule
    {
        return RecurringRule::factory()->rent()->create(array_merge([
            'user_id' => $this->user->id,
            'account_id' => $this->account->id,
            'category_id' => $this->category->id,
        ], $overrides));
    }

    private function generate(string $date): array
    {
        return app(RecurringOccurrenceService::class)->generateDue(CarbonImmutable::parse($date));
    }

    /* ================================================================
     * أول استحقاق = start_date حرفيًا + التوليد الصحيح
     * ================================================================ */

    public function test_first_due_is_start_date_and_generates_once(): void
    {
        $rule = $this->rule(['start_date' => '2027-01-01']);
        $this->assertSame('2027-01-01', $rule->next_due_at->toDateString());

        $report = $this->generate('2027-01-01');

        $this->assertSame(1, $report['checked']);
        $this->assertSame(1, $report['generated']);

        // occurrence واحد + معاملة واحدة صحيحة + رصيد تغير مرة واحدة
        $this->assertSame(1, RecurringOccurrence::count());
        $this->assertDatabaseHas('transactions', [
            'user_id' => $this->user->id,
            'account_id' => $this->account->id,
            'category_id' => $this->category->id,
            'type' => 'expense',
            'amount' => 2500,
            'currency' => 'MAD',
            'transaction_date' => '2027-01-01 00:00:00',
        ]);
        $this->assertSame(7500.0, (float) $this->account->fresh()->balance);

        // الموعد تقدم لفبراير من المرساة
        $this->assertSame('2027-02-01', $rule->fresh()->next_due_at->toDateString());

        $this->assertDatabaseHas('recurring_occurrences', [
            'recurring_rule_id' => $rule->id,
            'status' => 'generated',
        ]);

        // الوصف يوسم «(التزام متكرر)»
        $this->assertDatabaseHas('transactions', [
            'description' => 'كراء المنزل (التزام متكرر)',
        ]);
    }

    public function test_rerun_same_date_creates_no_duplicates(): void
    {
        $rule = $this->rule(['start_date' => '2027-01-01']);
        $this->generate('2027-01-01');

        // ★ محاكاة انقطاع قبل تقديم الموعد (أو تشغيل متزامن):
        // إعادة معالجة نفس التاريخ تصطدم بالسجل الموجود → لا تكرار
        $rule->fresh()->update(['next_due_at' => '2027-01-01']);
        $report = $this->generate('2027-01-01');

        $this->assertSame(1, $report['checked']);
        $this->assertSame(1, $report['skipped']);
        $this->assertSame(0, $report['generated']);

        // لا سجل ولا معاملة مكررة — القيد الفريد حارس التكرار
        $this->assertSame(1, RecurringOccurrence::count());
        $this->assertSame(1, Transaction::count());
        $this->assertSame(7500.0, (float) $this->account->fresh()->balance);

        // الموعد تقدم من جديد بعد المعالجة
        $this->assertSame('2027-02-01', $rule->fresh()->next_due_at->toDateString());
    }

    public function test_unique_constraint_rejects_direct_duplicate_insert(): void
    {
        $rule = $this->rule(['start_date' => '2027-01-01']);

        $payload = [
            'recurring_rule_id' => $rule->id,
            'due_date' => '2027-01-01',
            'status' => 'pending',
            'amount_snapshot' => 2500,
            'currency_snapshot' => 'MAD',
            'type_snapshot' => 'expense',
            'account_id_snapshot' => $this->account->id,
            'category_id_snapshot' => $this->category->id,
            'account_name_snapshot' => $this->account->name,
            'category_name_snapshot' => $this->category->name,
        ];

        RecurringOccurrence::create($payload);

        $this->expectException(\Illuminate\Database\QueryException::class);
        RecurringOccurrence::create($payload);
    }

    /* ================================================================
     * الدوريات الأخرى
     * ================================================================ */

    public function test_weekly_generates_all_due_dates(): void
    {
        $rule = $this->rule(['frequency' => 'weekly', 'start_date' => '2027-01-04']);

        $report = $this->generate('2027-01-18');

        $this->assertSame(3, $report['generated']);
        $this->assertSame(3, $rule->fresh()->occurrences()->count());
        $this->assertSame('2027-01-25', $rule->fresh()->next_due_at->toDateString());
        /* رصيد decimal يُقرأ string من SQLite — مقارنة رقمية صريحة */
        $this->assertEqualsWithDelta(10000 - 3 * 2500, (float) $this->account->fresh()->balance, 0.001);
    }

    public function test_yearly_generates_and_advances_a_year(): void
    {
        $rule = $this->rule(['frequency' => 'yearly', 'start_date' => '2026-12-16']);

        $report = $this->generate('2026-12-20'); // متأخر 4 أيام فقط → توليد

        $this->assertSame(1, $report['generated']);
        $this->assertSame('2027-12-16', $rule->fresh()->next_due_at->toDateString());
    }

    /* ================================================================
     * «اسألني» (auto_generate=false) — سجل pending + إشعار واحد
     * ================================================================ */

    public function test_ask_me_creates_pending_with_single_notification(): void
    {
        $rule = $this->rule(['auto_generate' => false, 'start_date' => '2027-01-01']);

        $report = $this->generate('2027-01-01');

        $this->assertSame(1, $report['pending']);
        $this->assertSame(0, $report['generated']);

        // لا معاملة ولا تغيير رصيد قبل الموافقة
        $this->assertSame(0, Transaction::count());
        $this->assertSame(10000.0, (float) $this->account->fresh()->balance);

        $occ = $rule->fresh()->occurrences()->first();
        $this->assertSame('pending', $occ->status);

        Notification::assertSentTo($this->user, RecurringTransaction::class, 1);

        // إعادة نفس التاريخ (محاكاية انقطاع): لا سجل جديد ولا إشعار جديد —
        // الإشعار يُرسل عند إنشاء السجل حصرًا (wasRecentlyCreated)
        $rule->fresh()->update(['next_due_at' => '2027-01-01']);
        $second = $this->generate('2027-01-01');
        $this->assertSame(1, $second['skipped']);
        $this->assertSame(0, $second['pending']);
        $this->assertSame(1, RecurringOccurrence::count());
        Notification::assertSentTo($this->user, RecurringTransaction::class, 1);
    }

    public function test_approve_then_approve_again_creates_single_transaction(): void
    {
        $rule = $this->rule(['auto_generate' => false, 'start_date' => '2027-01-01']);
        $this->generate('2027-01-01');

        $occ = $rule->fresh()->occurrences()->first();
        $service = app(RecurringOccurrenceService::class);

        $result = $service->approve($occ);

        // الرصيد تغير مرة واحدة فقط — بتاريخ الاستحقاق الأصلي
        $this->assertNotNull($result['transaction_id']);
        $this->assertSame(7500.0, (float) $this->account->fresh()->balance);
        $this->assertSame(1, Transaction::count());
        $this->assertSame('generated', $occ->fresh()->status);

        // الموافقة مرتين لا تنشئ معاملتين — رفض مهذب
        $refused = false;
        try {
            $service->approve($occ->fresh());
        } catch (\Exception $e) {
            $refused = true;
            $this->assertStringContainsString('عولج', $e->getMessage());
        }
        $this->assertTrue($refused, 'الموافقة على استحقاق مولد يجب أن تُرفض');
        $this->assertSame(1, Transaction::count());
        $this->assertSame(7500.0, (float) $this->account->fresh()->balance);
    }

    public function test_skip_never_touches_balance(): void
    {
        $rule = $this->rule(['auto_generate' => false, 'start_date' => '2027-01-01']);
        $this->generate('2027-01-01');

        $occ = $rule->fresh()->occurrences()->first();
        $service = app(RecurringOccurrenceService::class);

        $service->skip($occ);

        $this->assertSame('skipped', $occ->fresh()->status);
        $this->assertSame(0, Transaction::count());
        $this->assertSame(10000.0, (float) $this->account->fresh()->balance);

        // تجاوز مرتين → رفض مهذب
        $refused = false;
        try {
            $service->skip($occ->fresh());
        } catch (\Exception $e) {
            $refused = true;
        }
        $this->assertTrue($refused);
    }

    /* ================================================================
     * D6 — الاستحقاقات الفائتة: ≤14 يومًا توليد، الأقدم needs_review
     * ================================================================ */

    public function test_backlog_generates_recent_and_flags_old_as_needs_review(): void
    {
        $rule = $this->rule(['start_date' => '2026-11-01']);

        $report = $this->generate('2027-01-10');

        // 2026-11-01 و2026-12-01 أقدم من 14 يومًا → needs_review
        // 2027-01-01 متأخر 9 أيام فقط → توليد
        $this->assertSame(2, $report['needs_review']);
        $this->assertSame(1, $report['generated']);

        $this->assertDatabaseHas('recurring_occurrences', ['due_date' => '2026-11-01', 'status' => 'needs_review']);
        $this->assertDatabaseHas('recurring_occurrences', ['due_date' => '2026-12-01', 'status' => 'needs_review']);
        $this->assertDatabaseHas('recurring_occurrences', ['due_date' => '2027-01-01', 'status' => 'generated']);

        // رصيد تغير مرة واحدة فقط (الاستحقاق الحديث) — الفائت القديم بقرارك
        $this->assertSame(7500.0, (float) $this->account->fresh()->balance);
        $this->assertSame('2027-02-01', $rule->fresh()->next_due_at->toDateString());
    }

    /* ================================================================
     * D3 — التعليق عند حساب/فئة غير صالحة، بإشعار واحد فقط
     * ================================================================ */

    public function test_inactive_account_suspends_rule_with_single_notification(): void
    {
        $rule = $this->rule(['start_date' => '2027-01-01']);
        $this->account->update(['is_active' => false]);

        $report = $this->generate('2027-01-01');

        $this->assertSame(1, $report['suspended']);

        $fresh = $rule->fresh();
        $this->assertFalse($fresh->is_active);
        $this->assertNotNull($fresh->suspended_reason);
        $this->assertSame('الحساب المرتبط غير نشط', $fresh->suspended_reason);

        // لا occurrence ولا معاملة
        $this->assertSame(0, RecurringOccurrence::count());
        $this->assertSame(0, Transaction::count());

        Notification::assertSentTo($this->user, RecurringTransaction::class, 1);

        // تشغيل ثانٍ: القاعدة معلّقة → لا إشعار يومي مكرر
        $this->generate('2027-01-02');
        Notification::assertSentTo($this->user, RecurringTransaction::class, 1);
    }

    public function test_currency_mismatch_suspends_rule(): void
    {
        $rule = $this->rule(['start_date' => '2027-01-01']);
        $this->account->update(['currency' => 'USD']);

        $report = $this->generate('2027-01-01');

        $this->assertSame(1, $report['suspended']);
        $this->assertSame('عملة الحساب تغيّرت ولا تطابق عملة الالتزام', $rule->fresh()->suspended_reason);
    }

    public function test_deleted_category_suspends_rule(): void
    {
        $rule = $this->rule(['start_date' => '2027-01-01']);
        $this->category->delete(); // حذف ناعم — المحرك يجب أن يعلّق

        $report = $this->generate('2027-01-01');

        $this->assertSame(1, $report['suspended']);
        $this->assertSame('الفئة المرتبطة غير موجودة أو محذوفة', $rule->fresh()->suspended_reason);
    }

    /* ================================================================
     * end_date شامل — يوم الاستحقاق الأخير يُعالج ثم التوقف
     * ================================================================ */

    public function test_end_date_is_inclusive(): void
    {
        // التزام لمرة واحدة: البداية = النهاية
        $rule = $this->rule(['start_date' => '2027-03-01', 'end_date' => '2027-03-01']);

        $report = $this->generate('2027-03-05');

        $this->assertSame(1, $report['generated']);
        $this->assertSame(1, RecurringOccurrence::count());
        $this->assertSame(7500.0, (float) $this->account->fresh()->balance);

        // بعد تجاوز end_date: القاعدة تُختار لكن الحلقة تتوقف فورًا — لا جديد
        $second = $this->generate('2027-04-05');
        $this->assertSame(0, $second['generated']);
        $this->assertSame(1, RecurringOccurrence::count());
        $this->assertSame(7500.0, (float) $this->account->fresh()->balance);
    }

    /* ================================================================
     * الفشل — لا رصيد جزئي ولا حالة مضللة
     * ================================================================ */

    public function test_failed_generation_saves_status_without_partial_balance(): void
    {
        $rule = $this->rule(['start_date' => '2027-01-01']);
        $this->account->update(['balance' => 100]); // لا يكفي

        $report = $this->generate('2027-01-01');

        $this->assertSame(1, $report['failed']);

        // الرصيد لم يتغير إطلاقًا ولا معاملة
        $this->assertSame(100.0, (float) $this->account->fresh()->balance);
        $this->assertSame(0, Transaction::count());

        $occ = $rule->fresh()->occurrences()->first();
        $this->assertSame('failed', $occ->status);
        $this->assertSame(1, $occ->attempts);
        $this->assertNotNull($occ->failure_reason);
        $this->assertStringContainsString('الرصيد غير كافٍ', $occ->failure_reason);

        // الموعد تقدم فلا يحاول كل يوم من جديد
        $this->assertSame('2027-02-01', $rule->fresh()->next_due_at->toDateString());

        // إشعار خطأ وصل
        Notification::assertSentTo($this->user, RecurringTransaction::class, 1);
    }

    /* ================================================================
     * سياسات صارمة — التعديل لا يمس التاريخ
     * ================================================================ */

    public function test_updating_rule_amount_keeps_historical_snapshot(): void
    {
        $rule = $this->rule(['start_date' => '2027-01-01']);
        $this->generate('2027-01-01');

        // تعديل القاعدة (مثال: زيادة الكراء) — يسري على القادم فقط
        app(RecurringRuleService::class)->update($rule->fresh(), [
            'amount' => 3000,
            'name' => $rule->name,
            'type' => $rule->type,
        ]);

        $occ = $rule->fresh()->occurrences()->first();
        $this->assertSame(2500.0, (float) $occ->amount_snapshot); // snapshot محفوظ

        $tx = Transaction::first();
        $this->assertSame(2500.0, (float) $tx->amount); // المعاملة لم تمس
    }

    /* ================================================================
     * التراكب الذهبي — التوليد يطلق فحص ميزانية الفئة
     * ================================================================ */

    public function test_generated_transaction_triggers_budget_alert(): void
    {
        Budget::factory()->create([
            'user_id' => $this->user->id,
            'category_id' => $this->category->id,
            'amount' => 3000,
            'warn_pct' => 80,
            'critical_pct' => 100,
            /* ★ بلا تراكم — وإلا أضاف rollover الشهر السابق الفارغ
             * إلى الحد الفعلي فانخفضت النسبة تحت عتبة التنبيه. */
            'rollover_enabled' => false,
        ]);

        CarbonImmutable::setTestNow(CarbonImmutable::parse('2027-01-01 12:00:00'));

        try {
            $this->rule(['start_date' => '2027-01-01']);
            $report = $this->generate('2027-01-01');

            $this->assertSame(1, $report['generated']);

            // 2500 من 3000 = 83% > warn 80 → تنبيه الميزانية عبر TransactionChanged
            Notification::assertSentTo($this->user, \App\Notifications\BudgetAlert::class);
        } finally {
            CarbonImmutable::setTestNow(null);
        }
    }

    /* ================================================================
     * الأمر — recurring:generate --date
     * ================================================================ */

    public function test_artisan_command_generates_and_reports(): void
    {
        $this->rule(['start_date' => '2027-01-01']);

        $this->artisan('recurring:generate', ['--date' => '2027-01-01'])
            ->expectsOutputToContain('generated')
            ->assertExitCode(0);

        $this->assertSame(1, RecurringOccurrence::count());
    }

    public function test_artisan_command_rejects_invalid_date(): void
    {
        $this->artisan('recurring:generate', ['--date' => 'not-a-date'])
            ->assertExitCode(1);
    }
}
