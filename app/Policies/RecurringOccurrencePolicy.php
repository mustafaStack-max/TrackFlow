<?php

namespace App\Policies;

use App\Models\RecurringOccurrence;
use App\Models\User;

/**
 * ★ الملكية عبر القاعدة: occurrence->rule->user_id —
 * لا تُفترض الملكية من إخفاء الأزرار في React (خطة v3 §7.2).
 */
class RecurringOccurrencePolicy
{
    public function view(User $user, RecurringOccurrence $occurrence): bool
    {
        return $this->ownedByUser($user, $occurrence);
    }

    public function approve(User $user, RecurringOccurrence $occurrence): bool
    {
        return $this->ownedByUser($user, $occurrence);
    }

    public function skip(User $user, RecurringOccurrence $occurrence): bool
    {
        return $this->ownedByUser($user, $occurrence);
    }

    private function ownedByUser(User $user, RecurringOccurrence $occurrence): bool
    {
        return $occurrence->rule && $user->id === $occurrence->rule->user_id;
    }
}
