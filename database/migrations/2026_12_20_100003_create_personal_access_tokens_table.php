<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/*
 * ★ جداول Sanctum (توكنات المزامنة) — خطة PWA الفصل 7.
 * Sanctum مثبت أصيلًا في المشروع لكن ترحيلة جداوله لم تكن منشورة
 * (المصادقة كانت جلسات الويب فقط). هذه الترحيلة القياسية لجدول
 * personal_access_tokens — توكن sync الشخصي يعيش هنا.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('personal_access_tokens', function (Blueprint $table) {
            $table->id();
            $table->morphs('tokenable');
            $table->string('name');
            $table->string('token', 64)->unique();
            $table->text('abilities')->nullable();
            $table->timestamp('last_used_at')->nullable();
            $table->timestamp('expires_at')->nullable();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('personal_access_tokens');
    }
};
