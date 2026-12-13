<?php

namespace App\Policies;

use App\Models\Transfer;
use App\Models\User;

class TransferPolicy
{
    public function viewAny(User $user): bool
    {
        return true;
    }

    public function view(User $user, Transfer $transfer): bool
    {
        return $user->id === $transfer->user_id;
    }

    public function create(User $user): bool
    {
        return false;
    }

    public function update(User $user, Transfer $transfer): bool
    {
        return $user->id === $transfer->user_id;
    }

    public function delete(User $user, Transfer $transfer): bool
    {
        return $user->id === $transfer->user_id;
    }

    public function restore(User $user, Transfer $transfer): bool
    {
        return false;
    }

    public function forceDelete(User $user, Transfer $transfer): bool
    {
        return false;
    }
}
