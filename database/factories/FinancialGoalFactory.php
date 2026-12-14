<?php

namespace Database\Factories;

use App\Models\FinancialGoal;
use App\Models\User;
use Illuminate\Database\Eloquent\Factories\Factory;

class FinancialGoalFactory extends Factory
{
    protected $model = FinancialGoal::class;

    public function definition(): array
    {
        $target = $this->faker->randomFloat(2, 2000, 50000);

        return [
            'user_id' => User::factory(),
            'account_id' => null,
            'name' => $this->faker->randomElement(['سيارة', 'حج', 'صندوق طوارئ', 'سفر', 'دراسة', 'منزل']),
            'target_amount' => $target,
            'saved_amount' => $this->faker->randomFloat(2, 0, $target * 0.8),
            'deadline' => $this->faker->optional(0.7)->dateTimeBetween('+15 days', '+1 year'),
            'color_hex' => $this->faker->randomElement(['#22d3aa', '#eab308', '#38bdf8', '#f472b6']),
            'notes' => null,
            'completed_at' => null,
        ];
    }

    public function completed(): static
    {
        return $this->state(function (array $attrs) {
            $target = $attrs['target_amount'] ?? 10000;

            return [
                'saved_amount' => $target,
                'completed_at' => now(),
            ];
        });
    }
}
