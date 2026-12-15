<?php

namespace App\Policies;

use App\Models\RecurringRule;
use App\Models\User;

class RecurringRulePolicy
{
    public function viewAny(User $user): bool
    {
        return true;
    }

    public function view(User $user, RecurringRule $rule): bool
    {
        return $this->ownedByUser($user, $rule);
    }

    public function create(User $user): bool
    {
        return true;
    }

    public function update(User $user, RecurringRule $rule): bool
    {
        return $this->ownedByUser($user, $rule);
    }

    public function delete(User $user, RecurringRule $rule): bool
    {
        return $this->ownedByUser($user, $rule);
    }

    private function ownedByUser(User $user, RecurringRule $rule): bool
    {
        return $user->id === $rule->user_id;
    }
}
