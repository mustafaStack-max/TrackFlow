<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Support\Carbon;
use Illuminate\Support\Str;

/**
 * ★ قاعدة التزام متكرر — «كراء المنزل 2500 MAD شهريًا».
 *
 * القاعدة = المرساة (start_date) + الدورية. حالة كل موعد على حدة
 * تُدار في recurring_occurrences (سجل الاستحقاقات) — لا حالة توليد
 * على القاعدة نفسها، ولا last_generated_at (يُشتق من آخر سجل).
 */
class RecurringRule extends Model
{
    use HasFactory, SoftDeletes;

    protected $table = 'recurring_rules';

    public const TYPE_EXPENSE = 'expense';
    public const TYPE_INCOME = 'income';
    public const FREQUENCY_WEEKLY = 'weekly';
    public const FREQUENCY_MONTHLY = 'monthly';
    public const FREQUENCY_YEARLY = 'yearly';

    protected $fillable = [
        'user_id', 'name', 'type', 'amount', 'currency',
        'category_id', 'account_id', 'frequency',
        'start_date', 'end_date', 'is_active', 'auto_generate',
        'next_due_at', 'suspended_reason', 'notes',
    ];

    protected $casts = [
        'amount' => 'decimal:2',
        'start_date' => 'date',
        'end_date' => 'date',
        'next_due_at' => 'date',
        'is_active' => 'boolean',
        'auto_generate' => 'boolean',
    ];

    protected static function booted(): void
    {
        static::creating(fn (RecurringRule $r) => $r->uuid ??= (string) Str::uuid());
    }

    /* ★ العلاقات */

    public function user()
    {
        return $this->belongsTo(User::class);
    }

    public function account()
    {
        return $this->belongsTo(Account::class);
    }

    public function category()
    {
        return $this->belongsTo(Category::class);
    }

    public function occurrences()
    {
        return $this->hasMany(RecurringOccurrence::class);
    }

    /* ★ النطاقات (Scopes) */

    public function scopeForUser(Builder $q, int $userId): Builder
    {
        return $q->where('user_id', $userId);
    }

    public function scopeActive(Builder $q): Builder
    {
        return $q->where('is_active', true);
    }

    /* ★ منطق الحالة — مشتق، لا يُخزّن */

    public function isEnded(?Carbon $today = null): bool
    {
        return $this->end_date !== null
            && $this->end_date->copy()->startOfDay()->lt(($today ?? now())->copy()->startOfDay());
    }

    /**
     * وضع العرض: active | paused (يدوي) | suspended (تلقائي بسبب) | ended.
     * «منتهية» اشتقاق من end_date (شامل — يوم الاستحقاق الأخير يُعالج).
     */
    public function statusKey(?Carbon $today = null): string
    {
        if ($this->isEnded($today)) {
            return 'ended';
        }

        if (! $this->is_active) {
            return $this->suspended_reason ? 'suspended' : 'paused';
        }

        return 'active';
    }
}
