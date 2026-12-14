<?php

namespace App\Policies;

use App\Models\FinancialGoal;
use App\Models\User;
use Illuminate\Auth\Access\Response;

class FinancialGoalPolicy
{
    public function viewAny(User $user): bool
    {
        return true;
    }

    public function view(User $user, FinancialGoal $goal): bool
    {
        return $this->ownedByUser($user, $goal);
    }

    public function create(User $user): bool
    {
        return true;
    }

    public function update(User $user, FinancialGoal $goal): bool
    {
        return $this->ownedByUser($user, $goal);
    }

    public function delete(User $user, FinancialGoal $goal): bool
    {
        return $this->ownedByUser($user, $goal);
    }

    private function ownedByUser(User $user, FinancialGoal $goal): bool
    {
        return $user->id === $goal->user_id;
    }
}
