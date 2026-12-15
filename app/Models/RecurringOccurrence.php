<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

/**
 * ★ سجل استحقاق واحد لقاعدة التزام متكرر — مصدر حقيقة حالة كل موعد.
 *
 * الفصل عن RecurringRule (القاعدة) هو القرار المعماري الجوهري (خطة v3 §1):
 * - منع التكرار: unique(recurring_rule_id, due_date) بدل طقوس last_generated_at
 * - «اسألني» = سجل pending + إشعار عند إنشاء السجل حصرًا
 * - الفائت الأقدم من 14 يومًا = needs_review «تحتاج مراجعتك» لا تخطي صامت
 *
 * الحقول snapshot_* لا تتغير أبدًا بعد الإنشاء — تعديل القاعدة يسري
 * على القادم فقط (§3 سياسات جامدة).
 */
class RecurringOccurrence extends Model
{
    use HasFactory;

    protected $table = 'recurring_occurrences';

    public const STATUS_PENDING = 'pending';
    public const STATUS_GENERATED = 'generated';
    public const STATUS_SKIPPED = 'skipped';
    public const STATUS_NEEDS_REVIEW = 'needs_review';
    public const STATUS_FAILED = 'failed';

    protected $fillable = [
        'recurring_rule_id', 'due_date', 'status',
        'amount_snapshot', 'currency_snapshot', 'type_snapshot',
        'account_id_snapshot', 'category_id_snapshot',
        'account_name_snapshot', 'category_name_snapshot',
        'transaction_id', 'attempts', 'processed_at', 'failure_reason',
    ];

    /* ★ date:Y-m-d — نفس سبب RecurringRule: صيغة تخزين موحدة
     * مع قيد unique(recurring_rule_id, due_date) والمقارنات. */
    protected $casts = [
        'due_date' => 'date:Y-m-d',
        'amount_snapshot' => 'decimal:2',
        'processed_at' => 'datetime',
    ];

    /* ★ العلاقات */

    public function rule()
    {
        return $this->belongsTo(RecurringRule::class, 'recurring_rule_id');
    }

    public function transaction()
    {
        return $this->belongsTo(Transaction::class);
    }

    /* ★ النطاقات (Scopes) */

    public function scopeForUser(Builder $q, int $userId): Builder
    {
        return $q->whereHas('rule', fn ($r) => $r->where('user_id', $userId));
    }

    public function scopeOpen(Builder $q): Builder
    {
        return $q->whereIn('status', [self::STATUS_PENDING, self::STATUS_NEEDS_REVIEW]);
    }

    /** ما يظهر في صندوق «تحتاج إجراءك»: بانتظار موافقة/مراجعة/فشل. */
    public function scopeNeedsAction(Builder $q): Builder
    {
        return $q->whereIn('status', [
            self::STATUS_PENDING,
            self::STATUS_NEEDS_REVIEW,
            self::STATUS_FAILED,
        ]);
    }

    /* ★ منطق الحالة */

    /** قابل للموافقة (إنشاء معاملة) — «اسألني» أو «تحتاج مراجعتك» فقط. */
    public function isApprovable(): bool
    {
        return in_array($this->status, [self::STATUS_PENDING, self::STATUS_NEEDS_REVIEW], true);
    }

    /** قابل للتجاوز — بما فيه failed (سجّلها المستخدم يدويًا أو قرر تركها). */
    public function isSkippable(): bool
    {
        return in_array($this->status, [
            self::STATUS_PENDING,
            self::STATUS_NEEDS_REVIEW,
            self::STATUS_FAILED,
        ], true);
    }
}
