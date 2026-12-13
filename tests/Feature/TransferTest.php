<?php

namespace Tests\Feature;

use App\Models\Account;
use App\Models\Transfer;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class TransferTest extends TestCase
{
    use RefreshDatabase;

    protected User $user;
    protected Account $bank;
    protected Account $cash;

    protected function setUp(): void
    {
        parent::setUp();

        $this->user = User::factory()->create();
        $this->bank = Account::factory()->create([
            'user_id' => $this->user->id,
            'name' => 'البنك',
            'balance' => 5000,
        ]);
        $this->cash = Account::factory()->create([
            'user_id' => $this->user->id,
            'name' => 'المحفظة',
            'balance' => 200,
        ]);
    }

    private function payload(array $overrides = []): array
    {
        return array_merge([
            'from_account_id' => $this->bank->id,
            'to_account_id' => $this->cash->id,
            'amount' => 1000,
            'fee' => 5,
            'description' => 'سحب من الصرّاف',
            'transfer_date' => '2026-12-13 10:00',
        ], $overrides);
    }

    public function test_transfer_moves_balances_atomically(): void
    {
        $res = $this->actingAs($this->user)->post(route('transfers.store'), $this->payload());
        $res->assertRedirect();

        $this->bank->refresh();
        $this->cash->refresh();

        /* المصدر: 5000 − (1000+5) = 3995 | المستقبِل: 200 + 1000 = 1200 */
        $this->assertEquals(3995, (float) $this->bank->balance);
        $this->assertEquals(1200, (float) $this->cash->balance);
        $this->assertDatabaseHas('transfers', [
            'user_id' => $this->user->id,
            'from_account_id' => $this->bank->id,
            'to_account_id' => $this->cash->id,
            'amount' => 1000,
        ]);
    }

    public function test_transfer_is_not_counted_as_expense_or_income(): void
    {
        $this->actingAs($this->user)->post(route('transfers.store'), $this->payload());

        /* لا سجل معاملات إطلاقًا — هذا جوهر العزل الإحصائي */
        $this->assertDatabaseCount('transactions', 0);
    }

    public function test_insufficient_balance_is_rejected(): void
    {
        $res = $this->actingAs($this->user)->post(route('transfers.store'), $this->payload([
            'amount' => 99999,
        ]));

        $res->assertSessionHasErrors('amount');
        $this->assertDatabaseCount('transfers', 0);

        $this->bank->refresh();
        $this->cash->refresh();
        $this->assertEquals(5000, (float) $this->bank->balance);
        $this->assertEquals(200, (float) $this->cash->balance);
    }

    public function test_same_account_rejected(): void
    {
        $res = $this->actingAs($this->user)->post(route('transfers.store'), $this->payload([
            'to_account_id' => $this->bank->id,
        ]));

        $res->assertSessionHasErrors('to_account_id');
        $this->assertDatabaseCount('transfers', 0);
    }

    public function test_delete_reverts_balances(): void
    {
        $this->actingAs($this->user)->post(route('transfers.store'), $this->payload());
        $transfer = Transfer::first();

        $res = $this->actingAs($this->user)->delete(route('transfers.destroy', $transfer->id));
        $res->assertRedirect();

        $this->bank->refresh();
        $this->cash->refresh();
        $this->assertEquals(5000, (float) $this->bank->balance);
        $this->assertEquals(200, (float) $this->cash->balance);
        $this->assertSoftDeleted('transfers', ['id' => $transfer->id]);
    }

    public function test_update_moves_balances_correctly(): void
    {
        $this->actingAs($this->user)->post(route('transfers.store'), $this->payload());
        $transfer = Transfer::first();

        /* تعديل المبلغ إلى 2000 (رسوم 5) */
        $res = $this->actingAs($this->user)->put(route('transfers.update', $transfer->id), $this->payload([
            'amount' => 2000,
        ]));
        $res->assertRedirect();

        $this->bank->refresh();
        $this->cash->refresh();
        /* إرجاع القديم: بنك 5000، محفظة 200 → تطبيق الجديد: بنك 5000−2005=2995، محفظة 2200 */
        $this->assertEquals(2995, (float) $this->bank->balance);
        $this->assertEquals(2200, (float) $this->cash->balance);
    }

    public function test_stranger_cannot_delete(): void
    {
        $this->actingAs($this->user)->post(route('transfers.store'), $this->payload());
        $transfer = Transfer::first();

        $stranger = User::factory()->create();
        $res = $this->actingAs($stranger)->delete(route('transfers.destroy', $transfer->id));
        $res->assertStatus(403);
    }

    public function test_stranger_account_cannot_be_used(): void
    {
        $stranger = User::factory()->create();
        $strangerAccount = Account::factory()->create(['user_id' => $stranger->id, 'balance' => 999999]);

        /* محاولة تحويل من حساب الغير إلى حسابي (سرقة عبر المصدر) */
        $res = $this->actingAs($this->user)->post(route('transfers.store'), $this->payload([
            'from_account_id' => $strangerAccount->id,
        ]));

        $res->assertSessionHasErrors('from_account_id');
        $this->assertDatabaseCount('transfers', 0);
        $strangerAccount->refresh();
        $this->assertEquals(999999, (float) $strangerAccount->balance);
    }
}
