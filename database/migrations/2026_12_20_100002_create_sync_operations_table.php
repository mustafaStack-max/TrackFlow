<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/*
 * ★ جدول خدمة التراكم (idempotency) — الفصل 6 من خطة PWA:
 * الخادم يحفظ op_id المعالجة لكل مستخدم؛ وصول الأمر مرة ثانية (انقطعت
 * الشبكة بعد الإرسال وقبل تأكيد الاستلام — السيناريو الكلاسيكي) يرد
 * skipped-duplicate بدل تكرار الصف. الجدول صغير ومسؤولية الخادم حصريًا.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('sync_operations', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->uuid('op_id');
            /* الحكم الصادر: applied | skipped-duplicate | conflict */
            $table->string('verdict', 32);
            $table->string('entity', 32)->nullable();
            $table->uuid('entity_uuid')->nullable();
            $table->timestamp('processed_at')->useCurrent();
            $table->timestamps();

            $table->unique(['user_id', 'op_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('sync_operations');
    }
};
