<?php

namespace Database\Factories;

use App\Models\Account;
use App\Models\User;
use Illuminate\Database\Eloquent\Factories\Factory;
use Illuminate\Support\Str;


/**
 * @extends Factory<Account>
 */
class AccountFactory extends Factory
{
    /**
     * Define the model's default state.
     *
     * @return array<string, mixed>
     */
    public function definition(): array
    {
        return [
            'user_id' => User::factory(),
            'uuid' => Str::uuid() ,
            'name' => fake()->randomElement(['Main Bank Account', 'Cash Wallet', 'Credit Card', 'Savings Account']),
            'type' => fake()->randomElement(['bank', 'cash', 'card', 'savings' , "other"]),
            /* ★ حتمي (سابقة BudgetFactory في 00a3f63): الرصيد العشوائي 500–15000
               جعل الاختبارات متقلبة — مصروف 2500 مع رصيدٍ أقل يُرفض بـ«الرصيد
               غير كافٍ» فتفشل موافقة الاستحقاق عشوائيًا (~14% من التشغيلات). */
            'balance' => 10000.00,
            'currency' => 'MAD',
            'color_hex' => fake()->hexColor(),
            'is_active' => true,
        ];
    }
}
