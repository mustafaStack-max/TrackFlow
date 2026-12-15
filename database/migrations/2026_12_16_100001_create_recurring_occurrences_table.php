<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        /* ★ حارس idempotent — نفس نمط financial_goals (PR #12) */
        if (Schema::hasTable('recurring_occurrences')) {
            return;
        }

        Schema::create('recurring_occurrences', function (Blueprint $table) {
            $table->id();
            $table->foreignId('recurring_rule_id')
                ->constrained('recurring_rules')->restrictOnDelete(); // سجل القاعدة تاريخ لا يُمحى

            $table->date('due_date');
            $table->enum('status', ['pending', 'generated', 'skipped', 'needs_review', 'failed'])
                ->default('pending');

            /* ★ Snapshot وقت إنشاء السجل — تاريخ ثابت لا يتأثر بتعديل القاعدة لاحقًا */
            $table->decimal('amount_snapshot', 12, 2);
            $table->char('currency_snapshot', 3);
            $table->enum('type_snapshot', ['expense', 'income']);
            $table->unsignedBigInteger('account_id_snapshot');   // بلا FK — التاريخ يبقى بعد أي حذف
            $table->unsignedBigInteger('category_id_snapshot');
            $table->string('account_name_snapshot', 60);          // للعرض التاريخي حتى لو غُيّر الاسم
            $table->string('category_name_snapshot', 60);

            /* معاملة واحدة لكل استحقاق والعكس — nullOnDelete:
             * حذف المستخدم لمعاملة مولدة (حذف ناعم لا يفعّل FK) يبقي
             * السجل generated ويُعرض مع تنبيه «المعاملة محذوفة». */
            $table->foreignId('transaction_id')->nullable()->unique()
                ->constrained('transactions')->nullOnDelete();

            $table->unsignedInteger('attempts')->default(0);
            $table->timestamp('processed_at')->nullable();
            $table->string('failure_reason')->nullable(); // رسالة قصيرة، بلا بيانات حساسة
            $table->timestamps();

            $table->unique(['recurring_rule_id', 'due_date']); // ★ ضمانة منع التكرار الأساسية
            $table->index(['status', 'due_date']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('recurring_occurrences');
    }
};
