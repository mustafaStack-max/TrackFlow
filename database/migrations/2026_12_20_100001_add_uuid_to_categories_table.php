<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/*
 * ★ المتطلب السابق المكتشف في خطة PWA (الفصل 2): جدول الفئات هو
 * الوحيد بين الكيانات الخمسة بلا عمود uuid — والمزامنة تعتمد uuid
 * كمفتاح عميل-خادم. ترحيلة صغيرة: عمود فريد + قيم رجعية للصفوف القائمة.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('categories', function (Blueprint $table) {
            $table->uuid('uuid')->nullable()->after('id');
        });

        /* تعبئة رجعية آمنة للصفوف القائمة ثم فرض الفريدية — القاعدة:
           الترحيلة قابلة لإعادة التشغيل (uuid يولد فقط للفارغ) */
        DB::table('categories')->whereNull('uuid')->get(['id'])->each(function ($row) {
            DB::table('categories')
                ->where('id', $row->id)
                ->whereNull('uuid')
                ->update(['uuid' => (string) Illuminate\Support\Str::uuid()]);
        });

        Schema::table('categories', function (Blueprint $table) {
            $table->unique('uuid');
        });
    }

    public function down(): void
    {
        Schema::table('categories', function (Blueprint $table) {
            $table->dropUnique(['uuid']);
            $table->dropColumn('uuid');
        });
    }
};
