<?php

namespace Tests\Feature;

use App\Models\Account;
use App\Models\Category;
use App\Models\PendingAction;
use App\Models\RecurringRule;
use App\Models\Transaction;
use App\Models\User;
use App\Services\Agent\ActionConfirmationService;
use App\Services\Agent\FinancialToolsService;
use App\Services\RecurringOccurrenceService;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Tests\TestCase;

/**
 * ★ اختبارات دمج الوكيل الذكي مع الالتزامات (خطة v3 §14.4):
 * اقتراح دون إنشاء قبل الموافقة، ورفض payload بحساب/فئة غير مملوكة،
 * ونجاح الإنشاء بعد الموافقة، والقراءة تميّز confirmed/detected/pending.
 */
class AgentRecurringActionTest extends TestCase
{
    use RefreshDatabase;

    protected User $user;
    protected Account $account;
    protected Category $category;
    protected ActionConfirmationService $confirmation;
    protected FinancialToolsService $tools;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();

        // وقت مجمّد لمنطق الاكتشاف الإحصائي (نافذة 12 شهرًا + نشِط خلال 60 يومًا)
        CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-12-16 12:00:00'));

        $this->user = User::factory()->create();
        $this->account = Account::factory()->create(['user_id' => $this->user->id]);
        $this->category = Category::factory()->create(['user_id' => $this->user->id]);

        $this->confirmation = app(ActionConfirmationService::class);
        $this->tools = app(FinancialToolsService::class);
    }

    protected function tearDown(): void
    {
        CarbonImmutable::setTestNow(null);
        parent::tearDown();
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
            'auto_generate' => true,
        ], $overrides);
    }

    /* ================= اقتراح دون إنشاء قبل الموافقة ================= */

    public function test_propose_creates_pending_action_but_no_rule(): void
    {
        $action = $this->confirmation->propose(
            $this->user,
            PendingAction::TYPE_CREATE_RECURRING_RULE,
            $this->payload(),
        );

        $this->assertSame(PendingAction::STATUS_PENDING, $action->status);
        $this->assertDatabaseCount('recurring_rules', 0); // ★ لا شيء قبل الموافقة

        // بطاقة الأثر: بلا ادعاءات — لا «رصيد متوقع»
        $impact = $action->impact_analysis;
        $this->assertSame(2500.0, (float) $impact['monthly_equivalent']);
        $this->assertSame(30000.0, (float) $impact['yearly_equivalent']);
        $this->assertSame('2027-01-01', $impact['first_due']);
        $this->assertArrayHasKey('income_share_pct', $impact);
        $this->assertArrayNotHasKey('expected_balance', $impact);
        $this->assertArrayNotHasKey('balance_after', $impact);
    }

    public function test_propose_rejects_missing_required_field(): void
    {
        $this->expectException(\Exception::class);
        $this->expectExceptionMessage('frequency');

        $this->confirmation->propose(
            $this->user,
            PendingAction::TYPE_CREATE_RECURRING_RULE,
            $this->payload(['frequency' => null]),
        );
    }

    public function test_propose_rejects_foreign_account(): void
    {
        $other = User::factory()->create();
        $otherAccount = Account::factory()->create(['user_id' => $other->id]);

        $refused = false;
        try {
            $this->confirmation->propose(
                $this->user,
                PendingAction::TYPE_CREATE_RECURRING_RULE,
                $this->payload(['account_id' => $otherAccount->id]),
            );
        } catch (\Exception $e) {
            $refused = true;
            $this->assertStringContainsString('الحساب', $e->getMessage());
        }

        $this->assertTrue($refused, 'حساب غير مملوك يجب أن يُرفض قبل إنشاء الاقتراح');
        $this->assertDatabaseCount('pending_actions', 0);
        $this->assertDatabaseCount('recurring_rules', 0);
    }

    public function test_propose_rejects_deleted_category(): void
    {
        $this->category->delete();

        $refused = false;
        try {
            $this->confirmation->propose(
                $this->user,
                PendingAction::TYPE_CREATE_RECURRING_RULE,
                $this->payload(),
            );
        } catch (\Exception $e) {
            $refused = true;
        }

        $this->assertTrue($refused);
        $this->assertDatabaseCount('pending_actions', 0);
    }

    /* ================= التنفيذ بعد الموافقة ================= */

    public function test_approve_executes_create_recurring_rule(): void
    {
        $action = $this->confirmation->propose(
            $this->user,
            PendingAction::TYPE_CREATE_RECURRING_RULE,
            $this->payload(['auto_generate' => false]),
        );

        $result = $this->confirmation->approve($action->token);

        $this->assertTrue($result['success']);
        $this->assertStringContainsString('كراء المنزل', $result['message']);

        $rule = RecurringRule::first();
        $this->assertNotNull($rule);
        $this->assertSame('2027-01-01', $rule->next_due_at->toDateString()); // حرفيًا
        $this->assertFalse((bool) $rule->auto_generate);
        $this->assertSame(PendingAction::STATUS_APPROVED, $action->fresh()->status);
        $this->assertNotNull($action->fresh()->executed_at);
    }

    /* ================= القراءة: confirmed / detected / pending ================= */

    private function seedMonthlyTransactions(string $description, float $amount, string $categoryId): void
    {
        foreach (['2026-09-01', '2026-10-01', '2026-11-01'] as $date) {
            Transaction::create([
                'user_id' => $this->user->id,
                'account_id' => $this->account->id,
                'category_id' => $categoryId,
                'type' => 'expense',
                'description' => $description,
                'amount' => $amount,
                'currency' => 'MAD',
                'transaction_date' => $date.' 10:00:00',
            ]);
        }
    }

    public function test_get_recurring_expenses_separates_confirmed_detected_and_pending(): void
    {
        // قاعدة مثبتة باسم مطابق لمجموعة معاملات — يجب استبعادها من المكتشف
        RecurringRule::factory()->rent()->create([
            'user_id' => $this->user->id,
            'account_id' => $this->account->id,
            'category_id' => $this->category->id,
            'auto_generate' => false,
        ]);

        $this->seedMonthlyTransactions('كراء المنزل', 2500, (string) $this->category->id);
        $this->seedMonthlyTransactions('اشتراك النادي الرياضي', 300, (string) $this->category->id);

        // استحقاق pending لقاعدة «اسألني»
        app(RecurringOccurrenceService::class)->generateDue(CarbonImmutable::parse('2027-01-01'));

        $result = $this->tools->getRecurringExpenses($this->user);

        // confirmed: القاعدة المثبتة — المصدر الرسمي
        $confirmedNames = collect($result['recurring']['confirmed'])->implode('name', ' | ');
        $this->assertStringContainsString('كراء المنزل', $confirmedNames);

        // detected: الاكتشاف الإحصائي بعد استبعاد المثبّت
        $detectedDescriptions = collect($result['recurring']['detected'])->implode('description', ' | ');
        $this->assertStringContainsString('اشتراك النادي الرياضي', $detectedDescriptions);
        $this->assertStringNotContainsString('كراء المنزل', $detectedDescriptions);

        // pending_occurrences: ما ينتظر قرار المستخدم
        $this->assertNotEmpty($result['recurring']['pending_occurrences']);
        $this->assertSame('pending', $result['recurring']['pending_occurrences'][0]['status']);
        $this->assertSame(2500.0, (float) $result['recurring']['pending_occurrences'][0]['amount']);

        // العدادات متسقة
        $this->assertSame(1, $result['counts']['confirmed']);
        $this->assertSame(1, $result['counts']['detected']);
        $this->assertSame(1, $result['counts']['pending_occurrences']);
    }

    public function test_get_recurring_expenses_excludes_other_users_data(): void
    {
        $other = User::factory()->create();
        $otherAccount = Account::factory()->create(['user_id' => $other->id]);
        $otherCategory = Category::factory()->create(['user_id' => $other->id]);

        $this->seedMonthlyTransactionsFor($other, $otherAccount, $otherCategory, 'كراء غرفة', 500);

        $result = $this->tools->getRecurringExpenses($this->user);

        $this->assertSame(0, $result['counts']['confirmed']);
        $this->assertSame(0, $result['counts']['detected']);
        $this->assertSame(0, $result['counts']['pending_occurrences']);
    }

    private function seedMonthlyTransactionsFor(User $user, Account $account, Category $category, string $description, float $amount): void
    {
        foreach (['2026-09-05', '2026-10-05', '2026-11-05'] as $date) {
            Transaction::create([
                'user_id' => $user->id,
                'account_id' => $account->id,
                'category_id' => $category->id,
                'type' => 'expense',
                'description' => $description,
                'amount' => $amount,
                'currency' => 'MAD',
                'transaction_date' => $date.' 10:00:00',
            ]);
        }
    }
}
