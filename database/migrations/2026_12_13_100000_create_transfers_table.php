<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * ★ التحويلات بين الحسابات — جدول مستقل تمامًا عن transactions.
     * عزل مقصود: التحويل ليس دخلًا ولا مصروفًا، فلا يظهر في
     * الاستهلاك الشهري/الميزانيات/التحليلات إطلاقًا.
     */
    public function up(): void
    {
        Schema::create('transfers', function (Blueprint $table) {
            $table->id();
            $table->uuid('uuid')->unique();

            $table->foreignId('user_id')->constrained('users')->cascadeOnDelete();
            $table->foreignId('from_account_id')->constrained('accounts')->cascadeOnDelete();
            $table->foreignId('to_account_id')->constrained('accounts')->cascadeOnDelete();

            /* المبلغ المُحوَّل كما دفعه المستخدم (قبل خصم الرسوم من المصدر) */
            $table->decimal('amount', 12, 2);
            /* رسوم التحويل الاختيارية — تخصم من المصدر فقط */
            $table->decimal('fee', 12, 2)->default(0);

            $table->char('currency', 3)->default('MAD');
            $table->string('description', 255)->nullable();
            $table->dateTime('transfer_date');

            $table->timestamps();
            $table->softDeletes();

            $table->index(['user_id', 'transfer_date']);
            $table->index(['from_account_id']);
            $table->index(['to_account_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('transfers');
    }
};
