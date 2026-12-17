<?php

namespace Tests\Feature;

use App\Models\Account;
use App\Models\Category;
use App\Models\Transfer;
use App\Models\Transaction;
use App\Models\User;
use App\Services\Metrics\WealthMetricsService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Tests\TestCase;

/**
 * ★ مقياس تطور الثروة (صفحة التحليلات) — بعد إصلاح الأخطاء الثلاثة:
 *
 * A) أول يوم في الفترة: كانت حركاته تُقفز من الخط كليًا (راتب أول الشهر يختفي
 *    → «نمو» سالب زائف وأرقام ناقصة وخط نقد مسطح).
 * B) الحسابات المحذوفة كانت تُعرض في الخط بينما «current» = النشطة فقط.
 * C) «start» المُرسلة للواجهة كانت ثروة ما قبل حركات أول يوم — لا ثروة أول نقطة.
 * D) الحركات المؤرخة مستقبلًا (أثرها على balance مُطبّق فور الإنشاء) كانت
 *    خارج نافذة الرسم → الخط ينتهي دونها: «خط نقد سالب» مستحيل ونمو زائف
 *    (تقرير المستخدم: خط النقد −292.86 بينما رصيده الحقيقي +89.14).
 */
class WealthMetricsTest extends TestCase
{
    use RefreshDatabase;

    protected User $user;
    protected Account $cash;
    protected Account $bank;
    protected Category $salary;

    protected function setUp(): void
    {
        parent::setUp();

        Carbon::setTestNow(Carbon::parse('2026-06-30 12:00:00'));

        $this->user = User::factory()->create();
        $this->cash = Account::factory()->create([
            'user_id' => $this->user->id,
            'name' => 'نقد',
            'balance' => 0, // نضبط الرصيد يدويًا تحت كل شاهد
        ]);
        $this->bank = Account::factory()->create([
            'user_id' => $this->user->id,
            'name' => 'بنك',
            'balance' => 0,
        ]);
        $this->salary = Category::factory()->create([
            'user_id' => $this->user->id,
            'name' => 'راتب',
        ]);
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow(null);
        parent::tearDown();
    }

    /* إنشاء معاملة مباشرة (الرصيد نضبطه يدويًا مع كل شاهد — الخدمة تقرأ
       التاريخ وتشتق الابتدائي، وهذا بالضبط الثابت الذي تختبره الحالات) */
    private function tx(Account $acc, string $type, float $amount, string $date): Transaction
    {
        return Transaction::create([
            'user_id' => $this->user->id,
            'account_id' => $acc->id,
            'category_id' => $this->salary->id,
            'type' => $type,
            'description' => 'شاهد',
            'amount' => $amount,
            'currency' => 'MAD',
            'transaction_date' => $date,
        ]);
    }

    private function flow(string $from, string $to): array
    {
        $svc = app(WealthMetricsService::class);

        return $svc->wealthFlow(
            $this->user,
            Carbon::parse($from),
            Carbon::parse($to)
        );
    }

    /* ─────────── A: معاملات أول يوم في الفترة ─────────── */

    public function test_first_day_transactions_enter_the_wealth_line(): void
    {
        // راتب 10000 يوم أول الفترة + مصروف 200 في اليوم التالي
        $this->tx($this->cash, 'income', 10000, '2026-06-01 09:00');
        $this->cash->update(['balance' => 10000]);
        $this->tx($this->cash, 'expense', 200, '2026-06-02 10:00');
        $this->cash->update(['balance' => 9800]);

        $w = $this->flow('2026-06-01', '2026-06-30');

        $this->assertCount(2, $w['points']);
        $last = end($w['points']);

        // قبل الإصلاح: 9800 - 10000 = سالب زائف. بعده: ثروة البداية 0 + كامل الحركات
        $this->assertEquals(9800.0, $last['total']);
        $this->assertEquals(9800.0, $last['acc_' . $this->cash->id]);
    }

    public function test_growth_is_measured_from_true_period_start(): void
    {
        $this->tx($this->cash, 'income', 10000, '2026-06-01 09:00');
        $this->cash->update(['balance' => 10000]);

        $w = $this->flow('2026-06-01', '2026-06-30');

        /* المرساة = ثروة ما قبل أي حركة داخل الفترة = 0
           → النمو = 10000 − 0 = +10000 (لا نقطة أولى بعد الراتب تُقاس منها) */
        $this->assertEquals(0.0, $w['start']);
        $this->assertEquals(10000.0, end($w['points'])['total']);
    }

    public function test_opening_balance_only_account_is_flat(): void
    {
        // حساب برصيد افتتاحي فقط (لا معاملات) — الخط مستقر على الرصيد نفسه
        $this->cash->update(['balance' => 5000]);

        $w = $this->flow('2026-06-01', '2026-06-30');

        $this->assertEquals(5000.0, $w['start']);
        $this->assertEquals(5000.0, end($w['points'])['total']);
        $this->assertEquals(5000.0, $w['current']);
    }

    /* ─────────── B: الحسابات المحذوفة ─────────── */

    public function test_deleted_accounts_are_excluded_from_chart(): void
    {
        $this->cash->update(['balance' => 3000]);

        $dead = Account::factory()->create([
            'user_id' => $this->user->id,
            'name' => 'مهجور',
            'balance' => 7000,
        ]);
        $dead->delete();

        $w = $this->flow('2026-06-01', '2026-06-30');

        $this->assertEquals(3000.0, $w['current']);

        $keys = array_column($w['lines'], 'key');
        $this->assertNotContains('acc_' . $dead->id, $keys);
        $this->assertContains('acc_' . $this->cash->id, $keys);
    }

    /* ─────────── التحويلات والرسوم ─────────── */

    public function test_transfers_move_wealth_between_accounts_and_fee_drains_it(): void
    {
        // نقد 6000 (افتتاحي)؛ تحويل 2000 برسوم 10 من النقد إلى البنك في منتصف الفترة
        $this->cash->update(['balance' => 6000]);
        $this->bank->update(['balance' => 0]);

        Transfer::create([
            'user_id' => $this->user->id,
            'from_account_id' => $this->cash->id,
            'to_account_id' => $this->bank->id,
            'amount' => 2000,
            'fee' => 10,
            'currency' => 'MAD',
            'transfer_date' => '2026-06-15 12:00',
            'description' => 'تحويل شاهد',
        ]);
        $this->cash->update(['balance' => 3990]);
        $this->bank->update(['balance' => 2000]);

        $w = $this->flow('2026-06-01', '2026-06-30');

        $last = end($w['points']);

        $this->assertEquals(3990.0, $last['acc_' . $this->cash->id]);
        $this->assertEquals(2000.0, $last['acc_' . $this->bank->id]);
        // الرسوم وحدها تنقص الثروة (التحويل بين حساباتي محايد)
        $this->assertEquals(5990.0, $last['total']);
        $this->assertEquals(5990.0, $w['current']);
    }

    public function test_transfer_on_first_day_is_not_skipped(): void
    {
        $this->cash->update(['balance' => 6000]);
        $this->bank->update(['balance' => 0]);

        Transfer::create([
            'user_id' => $this->user->id,
            'from_account_id' => $this->cash->id,
            'to_account_id' => $this->bank->id,
            'amount' => 1500,
            'fee' => 0,
            'currency' => 'MAD',
            'transfer_date' => '2026-06-01 08:00',
            'description' => 'تحويل أول يوم',
        ]);
        $this->cash->update(['balance' => 4500]);
        $this->bank->update(['balance' => 1500]);

        $w = $this->flow('2026-06-01', '2026-06-30');
        $last = end($w['points']);

        // قبل الإصلاح: تحويلات أول يوم تقفز → البنك يبقى 0 في الخط كله
        $this->assertEquals(1500.0, $last['acc_' . $this->bank->id]);
        $this->assertEquals(4500.0, $last['acc_' . $this->cash->id]);
        $this->assertEquals(6000.0, $last['total']);
    }

    /* ─────────── اشتقاق الرصيد الابتدائي ─────────── */

    public function test_future_dated_movements_close_the_line_at_real_balance(): void
    {
        /* إعادة إنتاج تقرير المستخدم حرفيًا:
           رصيد النقد الفعلي +89.14 لكن الخط كان −292.86 (سالب زائف)
           لأن حركة مستقبلية (382.00) أثرها على balance مُطبّق فورًا
           بينما نافذة الرسم تنتهي عند «اليوم» فتستبعدها. */
        $this->cash->update(['balance' => 89.14]);

        // حركة مؤرخة مستقبلًا (بعد نهاية الفترة) أثرها مُطبّق على الرصيد
        $this->tx($this->cash, 'expense', 382.00, '2026-07-15 09:00');

        $w = $this->flow('2026-06-01', '2026-06-30');
        $last = end($w['points']);

        // النافذة تُمدّ إلى آخر حركة → آخر نقطة = الرصيد الحي (لا −292.86)
        $this->assertEquals(89.14, $last['acc_' . $this->cash->id]);
        $this->assertEquals(89.14, $last['total']);
        $this->assertEquals(89.14, $w['current']);

        // المرساة لم تتأثر بالمستقبلي: نمو الفترة يُقاس من ثروة بدايتها
        $this->assertEquals(89.14, $w['start']);
    }

    public function test_future_dated_transfer_closes_the_line_at_real_balance(): void
    {
        $this->cash->update(['balance' => 3990.0]);
        $this->bank->update(['balance' => 2000.0]);

        // تحويل مستقبلي أثره مُطبّق على الرصيدين فور الإنشاء
        Transfer::create([
            'user_id' => $this->user->id,
            'from_account_id' => $this->cash->id,
            'to_account_id' => $this->bank->id,
            'amount' => 500,
            'fee' => 10,
            'currency' => 'MAD',
            'transfer_date' => '2026-07-20 10:00',
            'description' => 'تحويل مستقبلي',
        ]);
        $this->cash->update(['balance' => 3480.0]);
        $this->bank->update(['balance' => 2500.0]);

        $w = $this->flow('2026-06-01', '2026-06-30');
        $last = end($w['points']);

        $this->assertEquals(3480.0, $last['acc_' . $this->cash->id]);
        $this->assertEquals(2500.0, $last['acc_' . $this->bank->id]);
        $this->assertEquals(5980.0, $last['total']);
        $this->assertEquals(5980.0, $w['current']);
    }

    public function test_initial_balance_is_derived_from_history_before_period(): void
    {
        // معاملات تاريخية قبل الفترة + رصيد حالي مطابق → الخط يبدأ من الصفر التاريخي
        $this->tx($this->cash, 'income', 4000, '2026-05-10 09:00');
        $this->tx($this->cash, 'expense', 1000, '2026-05-20 10:00');
        $this->cash->update(['balance' => 3000]);

        $w = $this->flow('2026-06-01', '2026-06-30');

        $this->assertEquals(3000.0, $w['start']);
        $this->assertEquals(3000.0, end($w['points'])['total']);
        $this->assertEquals(3000.0, $w['current']);
    }

    /* ─────────── انزياح التاريخ الكامل (الإصلاح الجذري) ─────────── */

    public function test_full_date_shift_cannot_break_the_line(): void
    {
        /* سيناريو الإصلاح العكسي: آخر حركة قديمة (2026-05-15) لكن رصيد الحساب
           الحالي 89.14 — أي انزياح 382 بين الرصيد الحي وسجل الحركات
           (تعديل يدوي، استيراد، نسخة قديمة...). البناء الأمامي القديم كان
           يشتق رصيدًا ابتدائيًا سالبًا فيرسم الخط تحت الصفر كله. */
        $this->tx($this->cash, 'income', 500, '2026-05-15 09:00');
        $this->cash->update(['balance' => 89.14]);

        $w = $this->flow('2026-06-01', '2026-06-30');

        // لا حركات داخل النافذة: خط مستقر على الرصيد الحي — لا سالب زائف
        $this->assertEquals(89.14, $w['start']);
        $this->assertEquals(89.14, end($w['points'])['total']);
        $this->assertEquals(89.14, $w['current']);
        $this->assertEquals(89.14, end($w['points'])['acc_' . $this->cash->id]);
    }

    public function test_multiple_later_movements_keep_line_consistent_with_live_balance(): void
    {
        /* حركات متعددة بعد نهاية النافذة (مستقبلية/متأخرة) أثرها على الرصيد
           مطبّق: الخط داخل النافذة يظل صادقًا تاريخيًا ويغلق خارجها عند
           الرصيد الحي — البناء العكسي يضمن التطابق بالبنية لا بالصدفة. */
        $this->tx($this->cash, 'income', 1000, '2026-06-05 09:00');
        $this->tx($this->cash, 'expense', 382, '2026-07-15 10:00');
        $this->tx($this->cash, 'expense', 118, '2026-07-20 11:00');
        $this->cash->update(['balance' => 500.0]);

        $w = $this->flow('2026-06-01', '2026-06-30');
        $points = $w['points'];
        $last = end($points);

        // داخل النافذة: الراتب 1000 على الرصيد الافتتاحي 0
        $this->assertEquals(1000.0, $points[0]['total']);
        // النافذة تُمد للحركتين اللاحقتين → آخر نقطة = الرصيد الحي بالضرورة
        $this->assertEquals(500.0, $last['total']);
        $this->assertEquals(500.0, $w['current']);

        /* المرساة = ثروة ما قبل أول حركة داخل نافذة المستخدم (0):
           نمو «الفترة المعروضة» على الواجهة يقاس من الرصيد الحي إلى المرساة
           (تحسباته تجمع الحركات اللاحقة أيضًا لأنها ضمن نطاق الرسم الممتد)،
           أما المرساة نفسها فلا تتأثر باللاحق — هذا عقد الإصلاح. */
        $this->assertEquals(0.0, $w['start']);
        $this->assertCount(3, $points);
    }
}
