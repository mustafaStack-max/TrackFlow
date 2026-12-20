<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;

class Category extends Model
{
    use HasFactory , SoftDeletes ;

    protected $fillable = [
        "user_id" ,
        'name' ,
        "icon" ,
        "color_hex" ,
        "is_system" ,
        /* ★ مفتاح مزامنة العميل-الخادم — خطة PWA الفصل 2 (المتطلب السابق) */
        "uuid" ,
    ];

    protected static function booted(): void
    {
        /* ★ uuid يولد قبل الحفظ — نفس عقد بقية الكيانات في المشروع */
        static::creating(function (Category $c) {
            if (empty($c->uuid)) {
                $c->uuid = (string) \Illuminate\Support\Str::uuid();
            }
        });

        /* ★ إخلاء حصة Inertia المشتركة — الفئات تُغذي منتقي
           الإضافة السريعة (quickAdd) في كل صفحة.
           الفئة النظامية مشتركة (user_id فارغ) — نُخلي حينها
           حصص الجميع بسلامة، وهي عملية نادرة */
        static::created(fn (Category $c) => $c->user_id
            ? \App\Http\Middleware\HandleInertiaRequests::forgetShareCache($c->user_id)
            : null);
        static::updated(fn (Category $c) => $c->user_id
            ? \App\Http\Middleware\HandleInertiaRequests::forgetShareCache($c->user_id)
            : null);
        static::deleted(fn (Category $c) => $c->user_id
            ? \App\Http\Middleware\HandleInertiaRequests::forgetShareCache($c->user_id)
            : null);
    }

    public function user ()
    {
        return $this->belongsTo(User::class) ;
    }

    public function transactions ()
    {
        return $this->hasMany(Transaction::class);
    }

    public function budgets()
    {
        return $this->hasMany(Budget::class);
    }

    /**
     * ★ فئات المستخدم + النظامية مع إحصاءات الاستخدام في استعلام واحد
     *
     * تُستخدم في منتقي الفئات الذكي (CategoryPicker):
     * - usage_90d   : عدد معاملات المستخدم على الفئة في آخر 90 يومًا (التكرار)
     * - last_used_at: آخر مرة استعملها المستخدم (الحداثة)
     *
     * التقييد بمعاملات المستخدم نفسه مهم للفئات النظامية المشتركة
     * بين كل المستخدمين — وإلا تحسب معاملات الغير.
     */
    public function scopeForUserWithUsage($query, User $user)
    {
        return $query
            ->where(function ($q) use ($user) {
                $q->where('is_system', true)->orWhere('user_id', $user->id);
            })
            ->withCount(['transactions as usage_90d' => function ($q) use ($user) {
                $q->where('transactions.user_id', $user->id)
                    ->where('transaction_date', '>=', now()->subDays(90));
            }])
            ->withMax(['transactions as last_used_at' => function ($q) use ($user) {
                $q->where('transactions.user_id', $user->id);
            }], 'transaction_date');
    }
}
