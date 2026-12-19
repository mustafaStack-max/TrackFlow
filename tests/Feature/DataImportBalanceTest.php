<?php

namespace Tests\Feature;

use App\Models\Account;
use App\Models\Transaction;
use App\Models\User;
use App\Services\DataImportService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/*
 * ★ عقد استيراد النسخة الاحتياطية: الرصيد يُبنى من التاريخ لا من الملف.
 *
 * السيناريو القديم المعطوب كان: نسخ balance من الملف + معاملات لا تعكسه
 * = رصيد ميت يتصادم مع أول تعديل يدوي. هنا نتحقق من عقد البناء الجديد:
 * التاريخ وحده يقول الحقيقة، ورصيد الملف يُحترم عبر معاملة تسوية افتتاحية.
 */
class DataImportBalanceTest extends TestCase
{
    use RefreshDatabase;

    protected User $user;

    protected function setUp(): void
    {
        parent::setUp();

        $this->user = User::factory()->create();
    }

    private function importPayload(): array
    {
        /* محفظة: رصيد الملف 950، تاريخها: دخل 1000 ثم مصروف 50 */
        return [
            'accounts' => [
                [
                    'id' => 101,
                    'uuid' => 'aaaaaaaa-0000-4000-8000-000000000101',
                    'name' => 'المحفظة',
                    'type' => 'cash',
                    'balance' => 950,
                    'currency' => 'MAD',
                ],
            ],
            'categories' => [
                [
                    'id' => 201,
                    'name' => 'مطعم',
                    'is_system' => 0,
                ],
            ],
            'transactions' => [
                [
                    'uuid' => 'bbbbbbbb-0000-4000-8000-000000000001',
                    'account_id' => 101,
                    'category_id' => 201,
                    'type' => 'income',
                    'description' => 'دخل أولي',
                    'amount' => 1000,
                    'transaction_date' => '2026-12-01 10:00:00',
                ],
                [
                    'uuid' => 'bbbbbbbb-0000-4000-8000-000000000002',
                    'account_id' => 101,
                    'category_id' => 201,
                    'type' => 'expense',
                    'description' => 'غداء',
                    'amount' => 50,
                    'transaction_date' => '2026-12-05 13:00:00',
                ],
            ],
            'transfers' => [],
            'budgets' => [],
        ];
    }

    public function test_balance_is_built_from_history_not_copied_from_file(): void
    {
        /* رصيد الملف 950 = التاريخ (1000−50) هنا — لا حاجة لتسوية */
        (new DataImportService())->import($this->user, $this->importPayload());

        $account = Account::first();

        $this->assertEquals(950, (float) $account->balance);
        $this->assertEquals(950, (float) $account->fresh()->balance);

        /* لا تسوية حين يطابق التاريخ رصيد الملف */
        $this->assertSame(
            2,
            Transaction::where('description', '!=', 'تسوية استيراد — رصيد ما قبل التاريخ المسجل')->count()
        );
    }

    public function test_file_balance_shortfall_becomes_opening_adjustment_transaction(): void
    {
        /* رصيد الملف 1200 بينما التاريخ يبني 950 — فرق 250 يُدرج كتسوية افتتاحية */
        $payload = $this->importPayload();
        $payload['accounts'][0]['balance'] = 1200;

        (new DataImportService())->import($this->user, $payload);

        $account = Account::first();

        /* الرصيد النهائي = رصيد الملف، لكن عبر معاملة حقيقية لا رقم منسوخ */
        $this->assertEquals(1200, (float) $account->balance);

        $adjustment = Transaction::where(
            'description',
            'تسوية استيراد — رصيد ما قبل التاريخ المسجل'
        )->first();

        $this->assertNotNull($adjustment, 'معاملة التسوية الافتتاحية يجب أن تُدرج');
        $this->assertSame('income', $adjustment->type);
        $this->assertEquals(250, (float) $adjustment->amount);

        /* التسوية أقدم من أقدم معاملة مستوردة (2026-12-01) */
        $this->assertLessThan(
            '2026-12-01 10:00:00',
            $adjustment->transaction_date->format('Y-m-d H:i:s')
        );

        /* المجموع المضبوط: 950 تاريخ + 250 تسوية = 1200 */
        $sum = Transaction::where('account_id', $account->id)
            ->get()
            ->reduce(fn ($c, $t) => $c + ($t->type === 'income' ? $t->amount : -$t->amount), 0);
        $this->assertEquals(1200, (float) $sum);
    }

    public function test_import_is_idempotent(): void
    {
        /* استيراد نفس الملف مرتين لا يضاعف المعاملات ولا التسويات */
        $service = new DataImportService();
        $payload = $this->importPayload();
        $payload['accounts'][0]['balance'] = 1200;

        $service->import($this->user, $payload);
        $service->import($this->user, $payload);

        $this->assertSame(3, Transaction::count()); /* 2 معاملات + 1 تسوية */

        $account = Account::first();
        $this->assertEquals(1200, (float) $account->balance);
    }
}
