<?php

namespace Database\Seeders;

use App\Models\Category;
use Illuminate\Database\Seeder;

/*
 * ★ الفئات النظامية المشتركة (is_system = true، user_id = null)
 *
 * عقد البيانات: القوائم تعرضها لكل المستخدمين (forUserWithUsage في نموذج
 * الفئة)، وتحقق المعاملات/الميزانيات يقبلها بجانب فئات المستخدم. قبل هذا
 * الزرع لم تكن موجودة في قاعدة البيانات إطلاقًا — فمستخدم جديد يفتح
 * منتقي الفئات على قائمة شبه فارغة.
 *
 * تشغيل: php artisan db:seed --class=SystemCategorySeeder
 * (idempotent: أولOrCreate لكل اسم — إعادة التشغيل لا تكرر صفوفًا.)
 */
class SystemCategorySeeder extends Seeder
{
    public function run(): void
    {
        $categories = [
            // مصروفات
            ['name' => 'قوت ومونة',    'icon' => 'shopping-cart', 'color_hex' => '#4ade80'],
            ['name' => 'مواصلات',      'icon' => 'car',           'color_hex' => '#60a5fa'],
            ['name' => 'فواتير وخدمات', 'icon' => 'bolt',          'color_hex' => '#fbbf24'],
            ['name' => 'صحة',          'icon' => 'heart',         'color_hex' => '#f87171'],
            ['name' => 'تعليم',        'icon' => 'book',          'color_hex' => '#a78bfa'],
            ['name' => 'ترفيه',        'icon' => 'film',          'color_hex' => '#f472b6'],
            ['name' => 'ملبوسات',      'icon' => 'shirt',         'color_hex' => '#38bdf8'],
            // مداخيل
            ['name' => 'راتب',        'icon' => 'wallet',        'color_hex' => '#34d399'],
            ['name' => 'مداخيل أخرى',  'icon' => 'coins',         'color_hex' => '#2dd4bf'],
        ];

        foreach ($categories as $category) {
            Category::firstOrCreate(
                ['name' => $category['name'], 'is_system' => true],
                $category + ['user_id' => null, 'is_system' => true],
            );
        }
    }
}
