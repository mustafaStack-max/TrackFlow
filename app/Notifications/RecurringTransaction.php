<?php

namespace App\Notifications;

use Illuminate\Bus\Queueable;
use Illuminate\Notifications\Notification;

/**
 * ★ إشعارات الالتزامات المتكررة (خطة v3 §10) — قالب BudgetAlert
 * مع العقد الغني الموسّع (title/body/action...) الذي يعرضه
 * NotificationPresenter وNotificationCenter كما هو.
 *
 * الضوابط (§10):
 * - الإرسال عند إنشاء سجل الاستحقاق حصرًا (wasRecentlyCreated) —
 *   لا حاجة لجهاز منع تكرار منفصل: القيد الفريد هو الضمانة.
 * - بلا أرصدة في نص الإشعار (مبالغ فقط — خصوصية شاشة القفل).
 * - لا أزرار إجراءات في الإشعار (§2/8) — سجّل/تجاوز داخل الصفحة؛
 *   النقر يفتح صفحة الالتزامات (rule_uuid/occurrence_id مرفقة).
 *
 * Scenes: generated | pending | needs_review | suspended | failed
 */
class RecurringTransaction extends Notification
{
    use Queueable;

    public const SCENE_GENERATED = 'generated';
    public const SCENE_PENDING = 'pending';
    public const SCENE_NEEDS_REVIEW = 'needs_review';
    public const SCENE_SUSPENDED = 'suspended';
    public const SCENE_FAILED = 'failed';

    public function __construct(
        protected string $scene,
        protected array $ctx,
    ) {}

    public function via(object $notifiable): array
    {
        return ['database'];
    }

    public function toArray(object $notifiable): array
    {
        $name = $this->ctx['rule_name'] ?? 'الالتزام';
        $amount = (float) ($this->ctx['amount'] ?? 0);
        $currency = $this->ctx['currency'] ?? 'MAD';
        $dueDate = $this->ctx['due_date'] ?? null;
        $reason = $this->ctx['reason'] ?? null;

        [$level, $title, $body, $color, $icon] = match ($this->scene) {
            self::SCENE_GENERATED => [
                'info',
                "سجّلنا {$name}",
                "تم تسجيل {$amount} {$currency} بتاريخ {$dueDate} تلقائيًا.",
                'green',
                'recurring',
            ],
            self::SCENE_PENDING => [
                'info',
                "استحقاق {$name} حلّ",
                "استحقاق {$name} ({$amount} {$currency}) بتاريخ {$dueDate} بانتظار قرارك — سجّله أو تجاوزه من صفحة الالتزامات.",
                'cyan',
                'recurring',
            ],
            self::SCENE_NEEDS_REVIEW => [
                'warning',
                "استحقاق قديم لـ{$name} لم يُسجّل",
                "استحقاق {$name} بتاريخ {$dueDate} ({$amount} {$currency}) أقدم من أسبوعين — يحتاج قرارك: سجّله بتاريخه أو تجاوزه.",
                'amber',
                'recurring',
            ],
            self::SCENE_SUSPENDED => [
                'warning',
                "عُلّق التزام {$name}",
                "عُلّق الالتزام تلقائيًا: {$reason} — عالج السبب ثم استأنفه يدويًا من صفحة الالتزامات.",
                'amber',
                'recurring',
            ],
            self::SCENE_FAILED => [
                'error',
                "تعذر تسجيل استحقاق {$name}",
                "فشل تسجيل استحقاق {$dueDate} ({$amount} {$currency}): {$reason} — سجّله يدويًا أو تجاوزه من صفحة الالتزامات.",
                'red',
                'recurring',
            ],
            default => ['info', $name, '', 'green', 'recurring'],
        };

        $message = match ($this->scene) {
            self::SCENE_GENERATED => "سجّلنا {$name} — {$amount} {$currency} بتاريخ {$dueDate}",
            self::SCENE_PENDING => "استحقاق {$name} حلّ بتاريخ {$dueDate} — سجّله الآن؟",
            self::SCENE_NEEDS_REVIEW => "لديك استحقاق قديم لـ{$name} (بتاريخ {$dueDate}) لم يُسجّل",
            self::SCENE_SUSPENDED => "عُلّق التزام {$name}: {$reason}",
            self::SCENE_FAILED => "تعذر تسجيل استحقاق {$name} بتاريخ {$dueDate}",
            default => $name,
        };

        return [
            /* — متوافقة مع الواجهة والاختبارات القائمة — */
            'message' => $message,
            'level' => $level,

            /* — عرض غني في مركز الإشعارات (عقد BudgetAlert نفسه) — */
            'type' => 'recurring',
            'title' => $title,
            'body' => $body,
            'icon' => $icon,
            'color' => $color,
            'rule_uuid' => $this->ctx['rule_uuid'] ?? null,
            'occurrence_id' => $this->ctx['occurrence_id'] ?? null,
            'action' => [
                'label' => 'عرض الالتزامات',
                'url' => '/recurring',
            ],
        ];
    }
}
