<?php

namespace App\Support;

use Illuminate\Support\Collection;

/**
 * ★ موحّد شكل الإشعار بين API ومشاركة Inertia.
 * يضمن أن كل مستهلك (سطر JSON / props الواجهة) يرى نفس العقد الغني.
 */
class NotificationPresenter
{
    public static function present(object $n): array
    {
        $data = (array) $n->data;

        $type = $data['type'] ?? 'budget';
        $level = $data['level'] ?? 'info';

        return [
            'id' => $n->id,
            'type' => $type,
            'level' => $level,

            /* عرض غني */
            'title' => $data['title'] ?? ($data['message'] ?? ''),
            'body' => $data['body'] ?? '',
            'message' => $data['message'] ?? '',
            'icon' => $data['icon'] ?? $type,
            'color' => $data['color'] ?? match ($level) {
                'critical' => 'red',
                'warn' => 'amber',
                default => 'green',
            },
            'pct' => isset($data['pct']) ? (float) $data['pct'] : null,
            'budget' => $data['budget'] ?? null,
            'action' => $data['action'] ?? null,

            /* توقيت — نسخة نسبية جاهزة + ISO لإعادة الحساب محليًا */
            'created_at' => $n->created_at?->diffForHumans(),
            'created_at_iso' => $n->created_at?->toISOString(),
            'read_at' => $n->read_at,
        ];
    }

    public static function presentCollection(iterable $notifications): array
    {
        return Collection::make($notifications)
            ->map(fn ($n) => self::present($n))
            ->values()
            ->all();
    }
}
