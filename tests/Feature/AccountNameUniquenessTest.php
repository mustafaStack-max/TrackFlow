<?php

namespace Tests\Feature;

use App\Models\Account;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/*
 * ★ عقد تفرُّد اسم الحساب داخل المستخدم الواحد لا عبر المنصة كلها.
 *
 * القاعدة القديمة unique:accounts,name كانت عالمية: مستخدمان لا
 * يمكنهما امتلاك حساب "نقدية" معًا، وتحديث حساب باسمه نفسه كان يُرفض
 * لأن الاسم "موجود" (هو نفسه). الآن: التفرد داخل user_id، والتعديل
 * يتجاهل صف الحساب الحالي.
 */
class AccountNameUniquenessTest extends TestCase
{
    use RefreshDatabase;

    private function payload(array $overrides = []): array
    {
        return array_merge([
            'name' => 'نقدية',
            'type' => 'cash',
            'balance' => 0,
            'currency' => 'MAD',
        ], $overrides);
    }

    public function test_two_users_can_own_same_account_name(): void
    {
        $u1 = User::factory()->create();
        $u2 = User::factory()->create();

        $r1 = $this->actingAs($u1)->post(route('accounts.store'), $this->payload());
        $r2 = $this->actingAs($u2)->post(route('accounts.store'), $this->payload());

        $r1->assertSessionDoesntHaveErrors();
        $r2->assertSessionDoesntHaveErrors();

        $this->assertSame(2, Account::where('name', 'نقدية')->count());
    }

    public function test_same_user_cannot_duplicate_a_name(): void
    {
        $u = User::factory()->create();
        Account::factory()->create(['user_id' => $u->id, 'name' => 'نقدية', 'type' => 'cash']);

        $res = $this->actingAs($u)->post(route('accounts.store'), $this->payload(['name' => 'نقدية']));

        $res->assertSessionHasErrors('name');
    }

    public function test_update_keeps_own_name_without_conflict(): void
    {
        $u = User::factory()->create();
        $acc = Account::factory()->create([
            'user_id' => $u->id,
            'name' => 'نقدية',
            'type' => 'cash',
            'balance' => 500,
        ]);

        /* تعديل اللون فقط والاسم كما هو — يجب أن يمر */
        $res = $this->actingAs($u)->put(
            route('accounts.update', $acc),
            $this->payload(['name' => 'نقدية', 'balance' => 600, 'color_hex' => '#00e676'])
        );

        $res->assertSessionDoesntHaveErrors();
        $this->assertEquals(600, (float) $acc->fresh()->balance);
    }

    public function test_update_rejects_name_of_sibling_account(): void
    {
        $u = User::factory()->create();
        $acc = Account::factory()->create(['user_id' => $u->id, 'name' => 'نقدية', 'type' => 'cash']);
        Account::factory()->create(['user_id' => $u->id, 'name' => 'البنك', 'type' => 'bank']);

        $res = $this->actingAs($u)->put(
            route('accounts.update', $acc),
            $this->payload(['name' => 'البنك'])
        );

        $res->assertSessionHasErrors('name');
    }
}
