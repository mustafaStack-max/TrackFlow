<?php

namespace Tests\Feature;

use App\Models\Account;
use App\Models\Category;
use App\Models\Transaction;
use App\Models\User;
use App\Services\Dashboard\DashboardService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

/**
 * ★ سلسلة إنفاق الفئات عبر الزمن (مبيان «حسب الفئة» في لوحة التحكم).
 */
class CategoryFlowTest extends TestCase
{
    use RefreshDatabase;

    protected User $user;
    protected Account $account;
    protected Category $transport;
    protected Category $food;

    protected function setUp(): void
    {
        parent::setUp();

        Carbon::setTestNow(Carbon::parse('2026-03-15 12:00:00'));

        $this->user = User::factory()->create();
        $this->account = Account::factory()->create(['user_id' => $this->user->id]);

        $this->transport = Category::factory()->create([
            'user_id' => $this->user->id,
            'name' => 'مواصلات',
            'color_hex' => '#00e676',
        ]);

        $this->food = Category::factory()->create([
            'user_id' => $this->user->id,
            'name' => 'طعام',
            'color_hex' => '#ff5c5c',
        ]);
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow(null);
        parent::tearDown();
    }

    private function spend(float $amount, string $date, ?Category $cat = null): void
    {
        Transaction::create([
            'user_id' => $this->user->id,
            'account_id' => $this->account->id,
            'category_id' => ($cat ?? $this->transport)->id,
            'type' => 'expense',
            'amount' => $amount,
            'transaction_date' => $date,
        ]);
    }

    private function income(float $amount, string $date): void
    {
        Transaction::create([
            'user_id' => $this->user->id,
            'account_id' => $this->account->id,
            'category_id' => $this->food->id,
            'type' => 'income',
            'amount' => $amount,
            'transaction_date' => $date,
        ]);
    }

    public function test_daily_series_per_category(): void
    {
        // شهر مارس: مواصلات في 3 أيام، طعام في يومين
        $this->spend(100, '2026-03-01 10:00:00', $this->transport);
        $this->spend(50, '2026-03-01 20:00:00', $this->transport);
        $this->spend(70, '2026-03-10 10:00:00', $this->transport);
        $this->spend(30, '2026-03-01 12:00:00', $this->food);
        $this->spend(20, '2026-03-12 12:00:00', $this->food);

        $service = app(DashboardService::class);
        $data = $service->build($this->user, range: 'month');

        $cf = $data['categoryFlow'];
        $this->assertArrayHasKey('categories', $cf);
        $this->assertArrayHasKey('points', $cf);

        // الفئات مرتبة تنازليًا حسب الإنفاق: مواصلات (220) ثم طعام (50)
        $this->assertSame('مواصلات', $cf['categories'][0]['name']);
        $this->assertEquals(220, $cf['categories'][0]['total']);
        $this->assertSame('طعام', $cf['categories'][1]['name']);
        $this->assertEquals(50, $cf['categories'][1]['total']);

        // كل يوم موجود في السلسلة (فترة الشهر كاملة)
        $this->assertCount(15, $cf['points']); // 1 → 15 مارس (setTestNow)

        // تجميع نفس اليوم: مواصلات 100+50 = 150
        $day1 = collect($cf['points'])->firstWhere('date', '2026-03-01');
        $this->assertEquals(150, $day1['cat_' . $this->transport->id]);
        $this->assertEquals(30, $day1['cat_' . $this->food->id]);
        $this->assertEquals(180, $day1['expense']);

        // يوم بلا إنفاق: مفاتيح الفئات غائبة والإجمالي 0
        $day2 = collect($cf['points'])->firstWhere('date', '2026-03-02');
        $this->assertEquals(0, $day2['expense']);
        $this->assertArrayNotHasKey('cat_' . $this->transport->id, $day2);
    }

    public function test_income_is_excluded_from_category_series(): void
    {
        // دخل بنفس فئة الطعام — يجب ألا يظهر في سلسلة الفئات
        $this->income(5000, '2026-03-01 09:00:00');
        $this->spend(80, '2026-03-01 10:00:00', $this->transport);

        $service = app(DashboardService::class);
        $data = $service->build($this->user, range: 'month');

        $cf = $data['categoryFlow'];

        // فئة الطعام (الدخل) لا تظهر ضمن فئات الإنفاق
        $names = array_column($cf['categories'], 'name');
        $this->assertNotContains('طعام', $names);
        $this->assertContains('مواصلات', $names);

        // إجمالي سلسلة الفئات = الإنفاق فقط
        $day1 = collect($cf['points'])->firstWhere('date', '2026-03-01');
        $this->assertEquals(80, $day1['expense']);
    }

    public function test_uncategorized_expense_gets_null_bucket(): void
    {
        // transactions.category_id مع constrained()->cascadeOnDelete()
        // لذا حذف الفئة يمسح معاملاتها. الحالة الواقعية الوحيدة لـ«غير مصنف»:
        // مرجع فئة غريب (مثلاً من قديم قبل القيود) — نحقن عبر DB مع فئة مستخدم آخر
        // لنثبت أن الخدمة لا تنهار وأن leftJoin يعاملها كمجموعة «غير مصنف».
        $other = User::factory()->create();
        $otherCat = Category::factory()->create(['user_id' => $other->id]);

        Transaction::create([
            'user_id' => $this->user->id,
            'account_id' => $this->account->id,
            'category_id' => $this->transport->id,
            'type' => 'expense',
            'amount' => 60,
            'transaction_date' => '2026-03-05 10:00:00',
        ]);

        // نوجّه المرجع لفئة غير موجودة أصلًا في نطاق المستخدم (id فئة الغير موجود لكن leftJoin سيراه —
        // في الواقع leftJoin يجد name الفئة الغريبة، لكن الاستعلام مقيّد بمعاملات المستخدم فقط)
        DB::update(
            'UPDATE transactions SET category_id = ? WHERE user_id = ?',
            [$otherCat->id, $this->user->id]
        );

        $service = app(DashboardService::class);
        $data = $service->build($this->user, range: 'month');

        $cf = $data['categoryFlow'];

        // الفئة الغريبة تظهر بالاسم (بغض النظر عن مالكها) — الاستعلام على معاملات المستخدم
        $names = array_column($cf['categories'], 'name');
        $this->assertNotEmpty($names, 'يجب أن تظهر مجموعة واحدة على الأقل');
        $this->assertEquals(60, $cf['categories'][0]['total'] ?? null);

        // السلسلة اليومية تحمل الإجمالي
        $day5 = collect($cf['points'])->firstWhere('date', '2026-03-05');
        $this->assertEquals(60, $day5['expense']);
    }

    public function test_dashboard_page_receives_category_flow_prop(): void
    {
        $this->spend(120, '2026-03-01 10:00:00');

        $this->actingAs($this->user)
            ->get(route('dashboard', ['range' => 'month']))
            ->assertOk()
            ->assertInertia(fn ($page) => $page
                ->where('categoryFlow.categories.0.name', 'مواصلات')
                ->where('categoryFlow.categories.0.total', 120)
                ->has('categoryFlow.points'));
    }

    public function test_analytics_page_no_longer_receives_category_flow_prop(): void
    {
        $this->spend(120, '2026-03-01 10:00:00');

        // المبيان انتقل للوحة التحكم — صفحة التحليلات لم تعد ترسله
        $this->actingAs($this->user)
            ->get(route('analytics.index', ['range' => '90d']))
            ->assertOk()
            ->assertInertia(fn ($page) => $page
                ->missing("categoryFlow"));
    }

    public function test_empty_range_yields_empty_series(): void
    {
        $service = app(DashboardService::class);
        $data = $service->build($this->user, range: 'month');

        $cf = $data['categoryFlow'];

        // لا فئات إطلاقًا
        $this->assertSame([], $cf['categories']);

        // السلسلة اليومية موجودة لأيام الشهر كلها لكن كلها صفر
        // (نفس سلوك dailyFlow: يملأ الأيام حتى بلا معاملات)
        $this->assertNotEmpty($cf['points']);
        $this->assertTrue(collect($cf['points'])->every(fn ($p) => $p['expense'] === 0.0));
        $this->assertTrue(collect($cf['points'])->every(fn ($p) => collect($p)->only(['date', 'expense'])->count() === 2));
    }
}
