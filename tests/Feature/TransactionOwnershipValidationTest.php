<?php

namespace Tests\Feature;

use App\Models\Account;
use App\Models\Category;
use App\Models\Transaction;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/*
 * ★ عقد الملكية في التحقق: مرجع حساب/فئة مستخدم آخر = رفض تحقق (422)
 * لا عبور إلى الخدمة (التي كانت ترمي 500 عبر findOrFail على صف لا يملكه).
 *
 * الثغرة القديمة: exists:categories,id يفحص الوجود عبر كل المستخدمين،
 * فيمر معرف فئة الغريب من التحقق ثم findOrFail(user's accounts) يرمي
 * ModelNotFoundException → 500. القاعدة الآن تحصر الوجود بملكية المستخدم.
 */
class TransactionOwnershipValidationTest extends TestCase
{
    use RefreshDatabase;

    protected User $user;
    protected Account $ownAccount;
    protected Category $ownCategory;

    protected function setUp(): void
    {
        parent::setUp();

        $this->user = User::factory()->create();
        $this->ownAccount = Account::factory()->create([
            'user_id' => $this->user->id,
            'balance' => 10000,
        ]);
        $this->ownCategory = Category::factory()->create(['user_id' => $this->user->id]);
    }

    private function strangerIds(): array
    {
        $stranger = User::factory()->create();
        $account = Account::factory()->create(['user_id' => $stranger->id]);
        $category = Category::factory()->create(['user_id' => $stranger->id]);

        return [$account->id, $category->id];
    }

    private function basePayload(): array
    {
        return [
            'type' => 'expense',
            'description' => 'اختبار',
            'amount' => 50,
            'currency' => 'MAD',
            'transaction_date' => '2026-12-10',
            'payment_method' => 'cash',
        ];
    }

    public function test_store_rejects_stranger_category_id(): void
    {
        [$strangerAccount, $strangerCategory] = $this->strangerIds();

        $res = $this->actingAs($this->user)
            ->post(route('transactions.store'), $this->basePayload() + [
                'account_id' => $this->ownAccount->id,
                'category_id' => $strangerCategory,
            ]);

        $res->assertSessionHasErrors('category_id');
        $this->assertSame(0, Transaction::count());
    }

    public function test_store_rejects_stranger_account_id(): void
    {
        [$strangerAccount, $strangerCategory] = $this->strangerIds();

        $res = $this->actingAs($this->user)
            ->post(route('transactions.store'), $this->basePayload() + [
                'account_id' => $strangerAccount,
                'category_id' => $this->ownCategory->id,
            ]);

        $res->assertSessionHasErrors('account_id');
        $this->assertSame(0, Transaction::count());
    }

    public function test_update_rejects_stranger_account_id(): void
    {
        [$strangerAccount] = $this->strangerIds();

        $tx = Transaction::factory()->create([
            'user_id' => $this->user->id,
            'account_id' => $this->ownAccount->id,
            'category_id' => $this->ownCategory->id,
            'amount' => 100,
        ]);

        $res = $this->actingAs($this->user)
            ->put(route('transactions.update', $tx), $this->basePayload() + [
                'account_id' => $strangerAccount,
                'category_id' => $this->ownCategory->id,
                'amount' => 100,
            ]);

        $res->assertSessionHasErrors('account_id');

        /* المعاملة الأصلية لم تُلمس */
        $this->assertEquals(100, (float) $tx->fresh()->amount);
    }

    public function test_store_accepts_own_references(): void
    {
        $res = $this->actingAs($this->user)
            ->post(route('transactions.store'), $this->basePayload() + [
                'account_id' => $this->ownAccount->id,
                'category_id' => $this->ownCategory->id,
            ]);

        $res->assertSessionDoesntHaveErrors();
        $this->assertSame(1, Transaction::count());
        $this->assertEquals(9950, (float) $this->ownAccount->fresh()->balance);
    }

    /*
     * ★ الفئة النظامية (is_system، user_id فارغ) مشتركة بين المستخدمين
     * وتُعرض في منتقي الفئات (forUserWithUsage) — يجب أن يقبلها التحقق.
     * الثغرة القديمة: exists حصر الوجود بـ user_id فحسب، فاختيار أي
     * فئة نظامية من المنتقي = «The selected category id is invalid» (422)
     * بينما فئات الميزانيات (StoreBudgetRequest) تقبلها منذ البداية.
     */
    public function test_store_accepts_system_category(): void
    {
        $systemCategory = Category::factory()->create([
            'user_id' => null,
            'is_system' => true,
        ]);

        $res = $this->actingAs($this->user)
            ->post(route('transactions.store'), $this->basePayload() + [
                'account_id' => $this->ownAccount->id,
                'category_id' => $systemCategory->id,
            ]);

        $res->assertSessionDoesntHaveErrors();
        $this->assertSame(1, Transaction::count());
        $this->assertSame($systemCategory->id, (int) Transaction::first()->category_id);
    }

    public function test_update_accepts_system_category(): void
    {
        $systemCategory = Category::factory()->create([
            'user_id' => null,
            'is_system' => true,
        ]);

        $tx = Transaction::factory()->create([
            'user_id' => $this->user->id,
            'account_id' => $this->ownAccount->id,
            'category_id' => $this->ownCategory->id,
            'amount' => 100,
        ]);

        $res = $this->actingAs($this->user)
            ->put(route('transactions.update', $tx), $this->basePayload() + [
                'account_id' => $this->ownAccount->id,
                'category_id' => $systemCategory->id,
                'amount' => 100,
            ]);

        $res->assertSessionDoesntHaveErrors();
        $this->assertSame($systemCategory->id, (int) $tx->fresh()->category_id);
    }
}
