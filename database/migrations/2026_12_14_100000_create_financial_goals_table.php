<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // ★ حارس idempotent: أول تشغيل قُوطع بعد إنشاء الجدول وقبل
        // تسجيل السطر في migrations → كل إعادة تشغيل تصطدم بـ
        // "table already exists". إن كان الجدول موجودًا (من تشغيل سابق
        // متقطع) نتخطى الإنشاء ونترك Laravel يسجّل السطر فقط —
        // بلا فقدان بيانات ولا الحاجة إلى migrate:fresh.
        if (Schema::hasTable('financial_goals')) {
            return;
        }

        Schema::create('financial_goals', function (Blueprint $table) {
            $table->id();
            $table->uuid('uuid')->unique();
            $table->foreignId('user_id')->constrained('users')->cascadeOnDelete();

            $table->string('name', 60);
            $table->decimal('target_amount', 12, 2);
            $table->decimal('saved_amount', 12, 2)->default(0);
            // حساب اختياري يُربط به الهدف (مثلًا: ادخار في حساب توفير محدد)
            $table->foreignId('account_id')->nullable()->constrained('accounts')->nullOnDelete();
            $table->date('deadline')->nullable();
            $table->string('color_hex', 7)->nullable();
            $table->text('notes')->nullable();
            $table->timestamp('completed_at')->nullable();
            $table->timestamps();
            $table->softDeletes();

            $table->index(['user_id', 'deleted_at']);
            $table->index(['user_id', 'completed_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('financial_goals');
    }
};
