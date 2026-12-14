<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Support\Str;

class FinancialGoal extends Model
{
    use HasFactory, SoftDeletes;

    protected $table = 'financial_goals';

    protected $fillable = [
        'user_id', 'account_id', 'name', 'target_amount', 'saved_amount',
        'deadline', 'color_hex', 'notes', 'completed_at',
    ];

    protected $casts = [
        'target_amount' => 'decimal:2',
        'saved_amount' => 'decimal:2',
        'deadline' => 'date',
        'completed_at' => 'datetime',
    ];

    protected static function booted(): void
    {
        static::creating(fn (FinancialGoal $g) => $g->uuid ??= (string) Str::uuid());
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

    /* ★ النطاقات (Scopes) */
    public function scopeForUser(Builder $q, int $userId): Builder
    {
        return $q->where('user_id', $userId);
    }

    public function scopeOpen(Builder $q): Builder
    {
        return $q->whereNull('completed_at');
    }

    public function scopeCompleted(Builder $q): Builder
    {
        return $q->whereNotNull('completed_at');
    }

    /* ★ منطق الحالة — منطق واحد يُستخدم في الخدمة والعرض */
    public function isCompleted(): bool
    {
        return $this->completed_at !== null;
    }

    public function progressPct(): float
    {
        if ((float) $this->target_amount <= 0) {
            return 0.0;
        }

        return round(min((float) $this->saved_amount / (float) $this->target_amount, 1) * 100, 1);
    }

    public function remaining(): float
    {
        return max((float) $this->target_amount - (float) $this->saved_amount, 0);
    }

    public function daysLeft(): ?int
    {
        if (! $this->deadline) {
            return null;
        }

        return (int) ceil(now()->startOfDay()->diffInDays($this->deadline->copy()->startOfDay(), false));
    }

    /**
     * وضع الهدف: completed | on_track (في الموعد) | behind (متأخر عن الإيقاع) |
     * overdue (تجاوز الموعد النهائي دون إكمال).
     */
    public function statusKey(): string
    {
        if ($this->isCompleted()) {
            return 'completed';
        }

        $days = $this->daysLeft();

        // بلا موعد نهائي: فقط نسبة التقدم تحدد الوضع
        if ($days === null) {
            return 'on_track';
        }

        // تجاوز الموعد (deadline في الماضي، أي قبل اليوم) ولم يكتمل؛
        // يوم الموعد نفسه (days=0) ليس تجاوزًا — هو آخر فرصة للإكمال
        if ($days < 0) {
            return 'overdue';
        }

        // متأخر عن الإيقاع؟ نستعمل عمر الهدف الفعلي:
        // النسبة الزمنية المنقضية منذ الإنشاء حتى الآن مقابل كامل العمر (الإنشاء→الموعد)
        $created = $this->created_at?->startOfDay() ?? now()->startOfDay();
        $totalDays = (int) ceil($created->diffInDays($this->deadline->copy()->startOfDay(), false));
        $elapsedDays = (int) ceil($created->diffInDays(now()->startOfDay(), false));

        if ($totalDays <= 0) {
            // وُلد الهدف في يوم الموعد أو بعده — الإيقاع المتوقع هو كامل المبلغ
            $expected = (float) $this->target_amount;
        } else {
            $elapsedRatio = max(0, min($elapsedDays / $totalDays, 1));
            $expected = (float) $this->target_amount * $elapsedRatio;
        }

        return (float) $this->saved_amount >= $expected ? 'on_track' : 'behind';
    }

    /**
     * الإيقاع الشهري المطلوب للوصول في الموعد (MAD/شهر).
     */
    public function requiredMonthlyPace(): ?float
    {
        $days = $this->daysLeft();
        if ($days === null || $days <= 0) {
            return null;
        }

        return round($this->remaining() / max($days / 30, 1 / 30), 2);
    }
}
