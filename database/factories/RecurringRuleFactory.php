<?php

namespace Database\Factories;

use App\Models\Account;
use App\Models\Category;
use App\Models\RecurringRule;
use App\Models\User;
use Illuminate\Database\Eloquent\Factories\Factory;

class RecurringRuleFactory extends Factory
{
    protected $model = RecurringRule::class;

    public function definition(): array
    {
        return [
            'user_id' => User::factory(),
            // الحساب والفئة لنفس مستخدم القاعدة — Laravel يوسّع
            // الـ factories المتشعبة قبل تقييم الـ closures.
            'account_id' => fn (array $attrs) => Account::factory()->create(['user_id' => $attrs['user_id']])->id,
            'category_id' => fn (array $attrs) => Category::factory()->create(['user_id' => $attrs['user_id']])->id,

            'name' => $this->faker->randomElement(['كراء المنزل', 'راتب', 'اشتراك الإنترنت', 'قسط السيارة']),
            'type' => $this->faker->randomElement(['expense', 'income']),
            'amount' => $this->faker->randomFloat(2, 100, 5000),
            'currency' => 'MAD',
            'frequency' => 'monthly',
            'start_date' => '2027-01-01',
            'end_date' => null,
            'is_active' => true,
            'auto_generate' => true,
            'next_due_at' => fn (array $attrs) => $attrs['start_date'] ?? '2027-01-01',
            'suspended_reason' => null,
            'notes' => null,
        ];
    }

    /* ★ كراء المنزل — سيناريو الخطة (2500 MAD شهريًا أول استحقاق 2027-01-01) */
    public function rent(): static
    {
        return $this->state(fn () => [
            'name' => 'كراء المنزل',
            'type' => 'expense',
            'amount' => 2500,
            'frequency' => 'monthly',
            'start_date' => '2027-01-01',
            'auto_generate' => true,
        ]);
    }

    /* «اسألني» — لا توليد تلقائي، سجل pending + إشعار */
    public function askMe(): static
    {
        return $this->state(fn () => ['auto_generate' => false]);
    }

    public function paused(): static
    {
        return $this->state(fn () => ['is_active' => false]);
    }

    public function suspended(): static
    {
        return $this->state(fn () => [
            'is_active' => false,
            'suspended_reason' => 'الحساب المرتبط غير نشط',
        ]);
    }
}
