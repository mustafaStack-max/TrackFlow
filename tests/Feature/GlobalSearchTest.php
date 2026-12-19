<?php

namespace Tests\Feature;

use App\Models\Account;
use App\Models\Category;
use App\Models\FinancialGoal;
use App\Models\Transaction;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/*
 * ★ عقد البحث الشامل (Ctrl+K): نتائج حقيقية محصورة بالمستخدم.
 *
 * اللوحة القديمة كانت شكلية — حقل إدخال وأربعة اختصارات ثابتة لا تبحث
 * عن شيء. الآن /search يرد نتائج فعلية من بيانات المستخدم نفسه،
 * والحد الأدنى حرفان، ولا شيء من بيانات الغرباء يظهر أبدًا.
 */
class GlobalSearchTest extends TestCase
{
    use RefreshDatabase;

    protected User $user;

    protected function setUp(): void
    {
        parent::setUp();

        $this->user = User::factory()->create();
    }

    public function test_returns_empty_before_two_chars(): void
    {
        $res = $this->actingAs($this->user)->get('/search?q=' . rawurlencode('غ'));

        $res->assertOk()->assertJson(['results' => []]);
    }

    public function test_finds_transactions_by_description(): void
    {
        $account = Account::factory()->create(['user_id' => $this->user->id]);
        $category = Category::factory()->create(['user_id' => $this->user->id]);

        Transaction::factory()->create([
            'user_id' => $this->user->id,
            'account_id' => $account->id,
            'category_id' => $category->id,
            'description' => 'قهوة الصباح',
            'amount' => 12,
            'type' => 'expense',
        ]);

        $res = $this->actingAs($this->user)->get('/search?q=' . rawurlencode('قهوة'));

        $results = $res->assertOk()->json('results');

        $this->assertNotEmpty($results);
        $this->assertSame('transaction', $results[0]['kind']);
        $this->assertSame('قهوة الصباح', $results[0]['title']);
        $this->assertStringContainsString('12.00', $results[0]['subtitle']);
    }

    public function test_finds_accounts_categories_and_goals(): void
    {
        /* ★ عقد المتحكم: البحث يبدأ من حرفين (mb_strlen < 2 يردّ فارغًا —
           يثبته test_returns_empty_before_two_chars أعلاه). لذا الاستعلام
           هنا «تر» بحرفين، والأسماء الثلاثة تحويه:
           حساب ترفيهي / ترفيه / حجة ترقية اللابتوب */
        Account::factory()->create(['user_id' => $this->user->id, 'name' => 'حساب ترفيهي', 'type' => 'cash']);
        Category::factory()->create(['user_id' => $this->user->id, 'name' => 'ترفيه']);
        FinancialGoal::create([
            'user_id' => $this->user->id,
            'name' => 'حجة ترقية اللابتوب',
            'target_amount' => 15000,
            'saved_amount' => 3000,
            'deadline' => '2027-06-01',
        ]);

        $res = $this->actingAs($this->user)->get('/search?q=' . rawurlencode('تر'));

        $kinds = collect($res->assertOk()->json('results'))->pluck('kind')->unique()->values()->all();

        $this->assertContains('account', $kinds);
        $this->assertContains('category', $kinds);
        $this->assertContains('goal', $kinds);
    }

    public function test_other_users_data_never_leaks(): void
    {
        $stranger = User::factory()->create();
        $account = Account::factory()->create(['user_id' => $stranger->id, 'name' => 'سر الغريب']);
        Transaction::factory()->create([
            'user_id' => $stranger->id,
            'account_id' => $account->id,
            'description' => 'سر الغريب معاملة',
        ]);

        $res = $this->actingAs($this->user)->get('/search?q=' . rawurlencode('سر الغريب'));

        $this->assertSame([], $res->assertOk()->json('results'));
    }

    public function test_guest_gets_redirected(): void
    {
        $res = $this->get('/search?q=' . rawurlencode('شيء'));

        $res->assertRedirect();
    }
}
