<?php

namespace App\Notifications;

use Illuminate\Bus\Queueable;
use Illuminate\Notifications\Notification;

class BudgetAlert extends Notification
{
    use Queueable;

    /**
     * مستويات التنبيه وترتيبها — تُستخدم للترقية فقط (warn → critical).
     */
    public const LEVELS = ['none' => 0, 'warn' => 1, 'critical' => 2];

    public function __construct(
        protected string $name,
        protected array $item,
        protected string $level,
    ) {}

    public function via(object $notifiable): array
    {
        return ['database'];
    }

    public function toArray(object $notifiable): array
    {
        $pct = (float) $this->item['pct'];
        $level = $this->level;

        $message = $level === 'critical'
            ? "تجاوز: تجاوزت ميزانية «{$this->name}» — صرفت {$this->item['spent']} من {$this->item['effective']} MAD ({$pct}%)."
            : "تنبيه: وصلت إلى {$pct}% من ميزانية «{$this->name}» لهذا الشهر.";

        /* ★ عقد بيانات موسّع: نفس message/level القديم + حقول العرض الغنية */
        return [
            /* — متوافقة مع الواجهة والاختبارات القائمة — */
            'message' => $message,
            'level' => $level,

            /* — عرض غني في مركز الإشعارات — */
            'type' => 'budget',
            'title' => $level === 'critical'
                ? 'تجاوزت ميزانية «'.$this->name.'»'
                : 'اقتربت من حد «'.$this->name.'»',
            'body' => $level === 'critical'
                ? 'صرفت '.((float) $this->item['spent'] ?? 0).' من '.((float) $this->item['effective'] ?? 0).' MAD '
                    .($pct > 0 ? "(".round($pct)."%)" : '').' — المرجِع المتبقي: '.((float) ($this->item['remaining'] ?? 0)).' MAD'
                : 'استهلاكك بلغ '.round($pct).'% من الميزانية المتاحة لهذه الفترة',
            'icon' => 'budget',
            'color' => $level === 'critical' ? 'red' : 'amber',
            'pct' => $pct,
            'budget' => [
                'name' => $this->name,
                'id' => $this->item['id'] ?? null,
                'icon' => $this->item['icon'] ?? null,
                'color' => $this->item['color'] ?? null,
                'amount' => (float) $this->item['amount'] ?? 0,
                'effective' => (float) $this->item['effective'] ?? 0,
                'spent' => (float) $this->item['spent'] ?? 0,
                'remaining' => (float) ($this->item['remaining'] ?? 0),
                'status' => $this->item['status'] ?? $level,
                'period' => $this->item['period'] ?? 'monthly',
                'days_left' => $this->item['days_left'] ?? null,
                'overrun_date' => $this->item['overrun_date'] ?? null,
            ],
            'action' => [
                'label' => 'عرض الميزانية',
                'url' => '/budgets?focus='.($this->item['uuid'] ?? ''),
            ],
        ];
    }
}
