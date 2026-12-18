<?php

namespace Tests\Feature;

use App\Models\Account;
use App\Models\Category;
use App\Models\Transaction;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/*
 * سيناريو المستخدم الحقيقي الذي وُجدت هذه الميزة لأجله:
 * «أرى في المخطط أني صرفت 33 درهمًا يوم 12 — أين المعاملات؟»
 */
class DrilldownTest extends TestCase
{
    use RefreshDatabase;

    protected User $user;
    protected Account $cash;
    protected Category $food;

    protected function setUp(): void
    {
        parent::setUp();

        $this->user = User::factory()->create();
        $this->cash = Account::factory()->create([
            'user_id' => $this->user->id,
            'name' => 'المحفظة',
        ]);
        $this->food = Category::factory()->create([
            'user_id' => $this->user->id,
            'name' => 'مطعم',
        ]);

        /* يوم الـ 33 درهم: مطعم 20 + مطعم 13 | دخل 5000 من أول الشهر */
        $this->tx('2026-12-12 13:20', 'غداء العمل', 20, 'expense', $this->food);
        $this->tx('2026-12-12 21:45', 'قهوة مع صديق', 13, 'expense', $this->food);
        $this->tx('2026-12-01 09:00', 'راتب', 5000, 'income', null);
    }

    private function tx(string $date, string $desc, float $amount, string $type, ?Category $cat): Transaction
    {
        return Transaction::factory()->create([
            'user_id' => $this->user->id,
            'account_id' => $this->cash->id,
            'category_id' => $cat?->id,
            'type' => $type,
            'description' => $desc,
            'amount' => $amount,
            'transaction_date' => $date,
        ]);
    }

    private function ask(array $query): array
    {
        $res = $this->actingAs($this->user)
            ->get(route('dashboard.transactions', $query));

        $res->assertOk();

        return $res->json();
    }

    public function test_clicking_a_day_returns_that_day_transactions(): void
    {
        $data = $this->ask(['date' => '2026-12-12', 'range' => 'month']);

        /* 20 + 13 = 33 — الرقم الذي رآه المستخدم في المخطط */
        $this->assertSame(2, $data['meta']['count']);
        $this->assertEquals(33, $data['meta']['expense']);
        $this->assertEquals(0, $data['meta']['income']);
        $this->assertEquals(2, count($data['transactions']));
        $this->assertEquals(20, $data['transactions'][0]['amount']);
    }

    public function test_day_drilldown_includes_income_and_expense_together(): void
    {
        $this->tx('2026-12-12 08:00', 'استرجاع مبلغ', 150, 'income', null);

        $data = $this->ask(['date' => '2026-12-12', 'range' => 'month']);

        $this->assertSame(3, $data['meta']['count']);
        $this->assertEquals(150, $data['meta']['income']);
        $this->assertEquals(33, $data['meta']['expense']);
    }

    public function test_clicking_a_category_returns_only_its_expenses(): void
    {
        /* مصروف فئة أخرى في نفس الفترة — يجب ألا يظهر */
        $this->tx('2026-12-05 10:00', 'تاكسي', 40, 'expense',
            Category::factory()->create(['user_id' => $this->user->id, 'name' => 'نقل']));

        $data = $this->ask(['category' => $this->food->id, 'type' => 'expense', 'range' => 'month']);

        $this->assertSame(2, $data['meta']['count']);
        $this->assertEquals(33, $data['meta']['expense']);
        $this->assertTrue(
            collect($data['transactions'])->every(fn ($t) => $t['category'] === 'مطعم')
        );
    }

    public function test_uncategorised_bucket_matches_none_sentinel(): void
    {
        $data = $this->ask(['category' => 'none', 'type' => 'expense', 'range' => 'month']);

        /* راتب دخل — ليس مصروفًا غير مصنف */
        $this->assertSame(0, $data['meta']['count']);
    }

    public function test_clicking_an_account_returns_only_its_transactions(): void
    {
        $other = Account::factory()->create([
            'user_id' => $this->user->id,
            'name' => 'البنك',
        ]);
        $this->tx('2026-12-12 15:00', 'تذكرة سينما', 60, 'expense', $this->food)
            ->update(['account_id' => $other->id]);

        $data = $this->ask(['account' => $this->cash->id, 'range' => 'month']);

        $this->assertSame(3, $data['meta']['count']);
        $this->assertTrue(
            collect($data['transactions'])->every(fn ($t) => $t['account'] === 'المحفظة')
        );
    }

    public function test_other_users_data_never_leaks(): void
    {
        $stranger = User::factory()->create();
        $this->actingAs($stranger);

        $res = $this->get(route('dashboard.transactions', ['date' => '2026-12-12']));

        $this->assertSame(0, $res->json('meta.count'));
        $this->assertSame([], $res->json('transactions'));
    }

    public function test_custom_range_window_is_respected(): void
    {
        /* ميزانية قديمة خارج النافذة المخصصة — يجب أن تُستبعد */
        $this->tx('2026-10-02 12:00', 'شراء قديم', 99, 'expense', $this->food);

        $data = $this->ask([
            'date' => '2026-10-02',
            'range' => 'custom',
            'from' => '2026-10-01',
            'to' => '2026-10-05',
        ]);

        $this->assertSame(1, $data['meta']['count']);
        $this->assertEquals(99, $data['meta']['expense']);
    }
}
