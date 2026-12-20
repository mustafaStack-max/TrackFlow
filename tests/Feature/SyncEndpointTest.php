<?php

namespace Tests\Feature;

use App\Models\Account;
use App\Models\Category;
use App\Models\Transaction;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/*
 * ★ عقد واجهة المزامنة الخادمية — الفصول 6 و7 من خطة PWA.
 *
 * تستنسخ صرامة اختبارات الملكية القائمة (TransactionOwnershipValidation)
 * على مسار المزامنة: بيانات الغريب لا تُقبل ولا تظهر في الرد أبدًا،
 * idempotency يرد skipped-duplicate بلا تكرار، والدفعة كلها داخل
 * معاملة قاعدة بيانات واحدة — إما كلها أو لا شيء.
 */
class SyncEndpointTest extends TestCase
{
    use RefreshDatabase;

    protected User $user;
    protected Account $account;
    protected Category $category;
    protected string $token;

    protected function setUp(): void
    {
        parent::setUp();

        $this->user = User::factory()->create();
        $this->account = Account::factory()->create([
            'user_id' => $this->user->id,
            'balance' => 10000,
        ]);
        $this->category = Category::factory()->create(['user_id' => $this->user->id]);

        /* توكن شخصي بقدرة sync حصرًا — المصادقة بالتوكن لا الجلسة */
        $this->token = $this->user->createToken('sync-token', ['sync'], now()->addDays(30))->plainTextToken;
    }

    private function op(array $overrides = []): array
    {
        /* overrides تطغى فعليًا — عامل + في PHP يعطي أولوية اليسار
           فكانت القيم الفاسدة في الاختبار لا تُطبق أبدًا */
        return array_merge([
            'op_id' => (string) \Illuminate\Support\Str::uuid(),
            'entity' => 'transactions',
            'uuid' => (string) \Illuminate\Support\Str::uuid(),
            'op' => 'create',
            'payload' => [
                'type' => 'expense',
                'category_id' => $this->category->id,
                'account_id' => $this->account->id,
                'amount' => '150.50',
                'description' => 'اختبار مزامنة',
                'transaction_date' => '2026-12-20T10:00:00',
                'payment_method' => 'cash',
                'tags' => [],
            ],
        ], $overrides);
    }

    private function sync(array $ops, array $extra = [])
    {
        return $this->postJson('/api/sync', [
            'ops' => $ops,
            'device_id' => 'test-device',
        ] + $extra, [
            'Authorization' => "Bearer {$this->token}",
            'Accept' => 'application/json',
        ]);
    }

    public function test_applied_creates_transaction_with_client_uuid_and_updates_balance(): void
    {
        $command = $this->op();

        $res = $this->sync([$command]);

        $res->assertOk();
        $res->assertJsonPath('verdicts.0.verdict', 'applied');
        $res->assertJsonPath('verdicts.0.row.uuid', $command['uuid']);

        /* uuid العميل هو مفتاح الصف في الخادم — الحفظ بالمعرّف المحلي */
        $this->assertDatabaseHas('transactions', [
            'uuid' => $command['uuid'],
            'amount' => 150.50,
        ]);
        $this->assertEquals(9849.50, (float) $this->account->fresh()->balance);
    }

    public function test_idempotency_duplicate_op_id_returns_skipped_and_no_double_row(): void
    {
        $command = $this->op();

        $first = $this->sync([$command]);
        $first->assertOk();

        /* السيناريو الكلاسيكي: انقطعت الشبكة بعد الإرسال وقبل التأكيد —
           العميل يعيد نفس الأمر حرفيًا */
        $second = $this->sync([$command]);

        $second->assertOk();
        $second->assertJsonPath('verdicts.0.verdict', 'skipped-duplicate');
        $second->assertJsonPath('verdicts.0.duplicate', true);

        $this->assertSame(1, Transaction::where('uuid', $command['uuid'])->count(), 'لا صف مكرر');
        $this->assertEquals(9849.50, (float) $this->account->fresh()->balance, 'الرصيد لم يُخصم مرتين');
    }

    public function test_stranger_account_conflict_not_silent_apply(): void
    {
        $stranger = User::factory()->create();
        $strangerAccount = Account::factory()->create(['user_id' => $stranger->id]);

        $command = $this->op();
        $command['payload']['account_id'] = $strangerAccount->id;

        $res = $this->sync([$command]);

        $res->assertOk();
        $res->assertJsonPath('verdicts.0.verdict', 'conflict');
        $res->assertJsonPath('verdicts.0.reason', 'account-not-found');

        /* عزل صفر: لا صف للغريب ولا للمستخدم */
        $this->assertSame(0, Transaction::count());
        $this->assertSame(10000, (int) $this->account->fresh()->balance);
    }

    public function test_stranger_data_never_appears_in_changes(): void
    {
        $stranger = User::factory()->create();
        $strangerAccount = Account::factory()->create(['user_id' => $stranger->id]);
        Transaction::factory()->create([
            'user_id' => $stranger->id,
            'account_id' => $strangerAccount->id,
        ]);

        $res = $this->sync([], ['since' => null]);

        $res->assertOk();
        $changes = $res->json('changes');

        /* بيانات الغريب لا تظهر في رد المزامنة أبدًا ولو بخطأ برمجي —
           لكن حسابات المستخدم نفسه (حسابه الخاص) تظهر كمسار طبيعي */
        $ownUuids = collect($changes['accounts'])->pluck('uuid')->map(fn ($u) => (string) $u);
        $this->assertContains((string) $this->account->uuid, $ownUuids, 'حساب المستخدم يظهر');
        $this->assertSame(0, count($changes['transactions']), 'معاملات الغريب لا تظهر');
        $this->assertFalse($ownUuids->contains((string) $strangerAccount->uuid), 'حساب الغريب لا يظهر');
    }

    public function test_changes_since_returns_only_rows_newer_than_since(): void
    {
        $old = Transaction::factory()->create([
            'user_id' => $this->user->id,
            'account_id' => $this->account->id,
            'updated_at' => now()->subDays(3),
        ]);

        $new = Transaction::factory()->create([
            'user_id' => $this->user->id,
            'account_id' => $this->account->id,
        ]);

        $res = $this->sync([], ['since' => now()->subDay()->toIso8601String()]);

        $res->assertOk();
        /* uuid كنص في JSON — والمصنع يعيد Ramsey\Uuid الكسول، فنطبّع للمقارنة */
        $uuids = collect($res->json('changes.transactions'))->pluck('uuid')->map(fn ($u) => (string) $u);

        $this->assertContains((string) $new->uuid, $uuids, 'الجديد يظهر');
        $this->assertNotContains((string) $old->uuid, $uuids, 'القديم لا يعاد');
    }

    public function test_requires_sync_ability_token(): void
    {
        /* توكن بلا قدرة sync — الرفض 403 لا 200 (الفصل 7) */
        $weakToken = $this->user->createToken('other-token', [])->plainTextToken;

        $res = $this->postJson('/api/sync', ['ops' => []], [
            'Authorization' => "Bearer {$weakToken}",
            'Accept' => 'application/json',
        ]);

        $this->assertSame(403, $res->status());
    }

    public function test_rejects_unauthenticated(): void
    {
        $res = $this->postJson('/api/sync', ['ops' => []], ['Accept' => 'application/json']);
        $res->assertUnauthorized();
    }

    public function test_batch_is_atomic_validation_failure_leaves_nothing(): void
    {
        /* أمر سليم + أمر فاسد البنية → التحقق 422 يرفض الطلب كله قبل أي صف */
        $good = $this->op();
        $bad = $this->op(['entity' => '']);

        $res = $this->sync([$good, $bad]);

        $res->assertStatus(422);
        $this->assertSame(0, Transaction::count(), 'لا صفوف دخلت — الدفعة كلها أو لا شيء');
    }

    public function test_sync_token_endpoint_issues_scoped_token_via_web_session(): void
    {
        $res = $this->actingAs($this->user)->getJson('/api/sync/token');

        $res->assertOk();
        $this->assertNotEmpty($res->json('token'));
        $this->assertNotNull($res->json('expires_at'));

        /* التوكن المصدَر يعمل على /api/sync مباشرة */
        $issued = $res->json('token');
        $ok = $this->postJson('/api/sync', ['ops' => []], [
            'Authorization' => "Bearer {$issued}",
            'Accept' => 'application/json',
        ]);
        $ok->assertOk();
    }

    public function test_logout_revokes_sync_token(): void
    {
        /* الفصل 7: لا يبقى في الهاتف «مفتاح خلفي» بعد الخروج */
        $res = $this->actingAs($this->user)->post('/logout');

        $res->assertRedirect('/');
        $this->assertSame(0, $this->user->tokens()->where('name', 'sync-token')->count(), 'توكن المزامنة أُسقط');

        /* التوكن المسلوح لم يعد يعمل */
        $denied = $this->postJson('/api/sync', ['ops' => []], [
            'Authorization' => "Bearer {$this->token}",
            'Accept' => 'application/json',
        ]);
        $denied->assertUnauthorized();
    }

    public function test_category_has_uuid_backfilled_and_generated(): void
    {
        /* المتطلب السابق (الفصل 2): uuid للفئات موجود ومولد */
        $this->assertNotNull($this->category->uuid);
        $this->assertNotNull($this->category->fresh()->uuid);

        /* الفئات النظامية تظهر في changes (مشتركة) */
        $system = Category::factory()->create(['user_id' => null, 'is_system' => true]);
        $res = $this->sync([], ['since' => null]);

        $uuids = collect($res->json('changes.categories'))->pluck('uuid');
        $this->assertContains($system->uuid, $uuids);
        $this->assertContains($this->category->uuid, $uuids);
    }
}
