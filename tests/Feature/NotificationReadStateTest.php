<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Tests\TestCase;

/**
 * ★ NotificationReadStateTest — يثبت سلوك القراءة الذي كان "يذهب ويعود":
 * أن تعليم المقروء يبقى، وأن الجلب بـ before يرجّع الأقدم فعليًا،
 * وأن read-all يردّ القاعة المحدثة + صفر غير مقروء في نفس الرد.
 */
class NotificationReadStateTest extends TestCase
{
    use RefreshDatabase;

    protected User $user;

    protected function setUp(): void
    {
        parent::setUp();
        Carbon::setTestNow(Carbon::parse('2026-03-15 12:00:00'));
        $this->user = User::factory()->create();
        $this->actingAs($this->user);
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow(null);
        parent::tearDown();
    }

    /** يزرع إشعارًا واحدًا بتاريخ صريح — أبعد أولاً للترقيم */
    private function seedNotification(string $minutesAgo, ?string $readAt = null): object
    {
        $n = $this->user->notifications()->create([
            'id' => (string) \Illuminate\Support\Str::uuid(),
            'type' => 'App\\Notifications\\BudgetAlert',
            'data' => json_encode(['type' => 'budget', 'title' => 't', 'body' => 'b', 'level' => 'warn', 'message' => 'm']),
            'read_at' => $readAt,
            'created_at' => now()->subMinutes($minutesAgo),
            'updated_at' => now()->subMinutes($minutesAgo),
        ]);
        return $n;
    }

    public function test_mark_one_read_persists_and_returns_zero(): void
    {
        $this->seedNotification('10');
        $id = $this->user->notifications()->first()->id;

        $res = $this->postJson("/notifications/{$id}/read");
        $res->assertOk()->assertJsonPath('ok', true)->assertJsonPath('unread_count', 0);

        $this->assertNotNull($this->user->notifications()->first()->read_at, 'read_at يجب أن يبقى معتمدًا بعد الرد');
    }

    public function test_read_all_returns_updated_list_inline(): void
    {
        $this->seedNotification('5');
        $this->seedNotification('9');

        $res = $this->postJson('/notifications/read-all');
        $res->assertOk()
            ->assertJsonPath('ok', true)
            ->assertJsonPath('unread_count', 0)
            ->assertJsonCount(2, 'notifications');

        $this->assertSame(0, $this->user->unreadNotifications()->count());
        /* القراءة تبقى — جلب لاحق يعيدها مقروءة */
        $this->getJson('/notifications')
            ->assertOk()
            ->assertJsonPath('unread_count', 0);
    }

    public function test_before_cursor_returns_only_older(): void
    {
        $recent = $this->seedNotification('5');   // أحدث من المؤشر — يجب استثناؤه
        $older = $this->seedNotification('40');   // أقدم من المؤشر — يجب جلبه

        $before = now()->subMinutes(10)->toISOString();

        $res = $this->getJson('/notifications?before=' . urlencode($before) . '&limit=50');
        $res->assertOk();

        $ids = collect($res->json('notifications'))->pluck('id');
        $this->assertTrue($ids->contains($older->id), 'الأقدم من المؤشر يجب أن يُجلب');
        $this->assertFalse($ids->contains($recent->id), 'الأحدث من المؤشر يجب ألا يُجلب');
    }

    public function test_unread_filter_ignores_read_ones(): void
    {
        $this->seedNotification('3', now()->subMinute()->format('Y-m-d H:i:s')); // مقروء
        $this->seedNotification('6'); // غير مقروء

        $res = $this->getJson('/notifications?filter=unread');
        $res->assertOk()->assertJsonCount(1, 'notifications');
        $this->assertSame(1, $res->json('unread_count'));
    }
}
