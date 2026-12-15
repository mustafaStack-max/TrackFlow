<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        /* ★ حارس idempotent — نفس نمط financial_goals (PR #12):
         * أول تشغيل قُوطع بعد إنشاء الجدول وقبل تسجيل السطر في
         * migrations → كل إعادة تشغيل تصطدم بـ "table already
         * exists". إن كان الجدول موجودًا نتخطى الإنشاء ونترك
         * Laravel يسجّل السطر فقط — بلا فقدان بيانات. */
        if (Schema::hasTable('recurring_rules')) {
            return;
        }

        Schema::create('recurring_rules', function (Blueprint $table) {
            $table->id();
            $table->uuid('uuid')->unique();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete(); // حذف المستخدم يمسح كل بياناته

            $table->string('name', 60);
            $table->enum('type', ['expense', 'income']);
            $table->decimal('amount', 12, 2);
            $table->char('currency', 3)->default('MAD'); // قيد المساواة مع عملة الحساب (لا تحويل في v1)

            /* restrict لا cascade: حذف حساب/فئة فعلي ممنوع ما
             * دامت قاعدة مرتبطة — نفس فلسفة منع حذف فئة ذات
             * معاملات في CategoryController. */
            $table->foreignId('category_id')->constrained()->restrictOnDelete();
            $table->foreignId('account_id')->constrained()->restrictOnDelete();

            $table->enum('frequency', ['weekly', 'monthly', 'yearly']);
            $table->date('start_date');            // أول استحقاق + المرساة الحسابية
            $table->date('end_date')->nullable();   // شامل ليوم الاستحقاق الأخير
            $table->boolean('is_active')->default(true);
            $table->boolean('auto_generate')->default(true);
            $table->date('next_due_at')->nullable();       // عند الإنشاء = start_date حرفيًا
            $table->string('suspended_reason')->nullable(); // سبب التعليق (D3)
            $table->text('notes')->nullable();
            $table->timestamps();
            $table->softDeletes();

            $table->index(['is_active', 'next_due_at']); // استعلام الأمر اليومي
            $table->index(['user_id', 'is_active']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('recurring_rules');
    }
};
