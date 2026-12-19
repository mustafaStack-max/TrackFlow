<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Support\Str;

/**
 * ★ التحويل بين حسابين — ليس معاملة دخل/مصروف.
 * يستعلمه فقط: صفحة التحويلات، حركة الثروة، التصدير/الاستيراد.
 */
class Transfer extends Model
{
    use HasFactory, SoftDeletes;

    protected $fillable = [
        'uuid',
        'user_id',
        'from_account_id',
        'to_account_id',
        'amount',
        'fee',
        'currency',
        'description',
        'transfer_date',
    ];

    protected $casts = [
        'transfer_date' => 'datetime',
        'amount' => 'decimal:2',
        'fee' => 'decimal:2',
    ];

    protected static function booted(): void
    {
        static::creating(function (Transfer $t) {
            if (empty($t->uuid)) {
                $t->uuid = (string) Str::uuid();
            }
        });

        /* ★ إخلاء حصة Inertia المشتركة — التحويل يحرّف الأرصدة
           (ملخص الأصول) فيُخلي حصة صاحبه */
        $invalidate = fn (Transfer $t) => $t->user_id
            ? \App\Http\Middleware\HandleInertiaRequests::forgetShareCache($t->user_id)
            : null;
        static::created($invalidate);
        static::updated($invalidate);
        static::deleted($invalidate);
    }

    /* ─────────── العلاقات ─────────── */

    public function user()
    {
        return $this->belongsTo(User::class);
    }

    public function fromAccount()
    {
        return $this->belongsTo(Account::class, 'from_account_id');
    }

    public function toAccount()
    {
        return $this->belongsTo(Account::class, 'to_account_id');
    }

    /* ─────────── النطاقات ─────────── */

    public function scopeBetweenAccounts(Builder $q, int $accountId, int $otherId): Builder
    {
        return $q->where(function ($w) use ($accountId, $otherId) {
            $w->where('from_account_id', $accountId)->where('to_account_id', $otherId)
                ->orWhere(fn ($w2) => $w2->where('from_account_id', $otherId)->where('to_account_id', $accountId));
        });
    }
}
