<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/*
 * ★ تنظيف ما هجره التطوير — جداول بلا أي مرجع في الكود:
 *
 *  - behavioral_snapshots و agent_reminders أنشأتهما هجرة
 *    agent_intelligence (2026_09_16) لخدمات ذكاء لم تُبنَ قط —
 *    لا نموذج ولا استعلام ولا seed يشير إلى أي منهما.
 *  - العمود transactions.occurred_at من نفس الهجرة: فكرة وقت
 *    المعاملة الفعلي لم تُستهلك أبدًا (transaction_date هو المستخدم
 *    في كل الاستعلامات والواجهات) — عمود ميت يُهدر صفًا في كل فهرس
 *    ثانوي وسطرًا في كل تصدير.
 *
 * ملاحظة أمان: عمليات التنظيف idempotent (hasTable/hasColumn)
 * حتى تعمل على قواعد بُنيت بمراحل مختلفة.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::dropIfExists('agent_reminders');
        Schema::dropIfExists('behavioral_snapshots');

        if (Schema::hasColumn('transactions', 'occurred_at')) {
            Schema::table('transactions', function (Blueprint $table) {
                $table->dropColumn('occurred_at');
            });
        }
    }

    public function down(): void
    {
        /* لا استعادة — هذه كيانات لم تُستخدم قط؛ إعادة إنشائها
           يعيد الموت نفسه. الهجرتان الأصليتان في git history. */
    }
};
