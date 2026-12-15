<?php

namespace App\Providers;

use Illuminate\Support\Facades\Vite;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\ServiceProvider;
use App\Events\TransactionChanged;
use App\Listeners\CheckBudgetThresholds;
use App\Models\Transfer;
use App\Models\FinancialGoal;
use App\Models\RecurringOccurrence;
use App\Models\RecurringRule;
use App\Policies\TransferPolicy;
use App\Policies\FinancialGoalPolicy;
use App\Policies\RecurringOccurrencePolicy;
use App\Policies\RecurringRulePolicy;
use Illuminate\Support\Facades\Event;


class AppServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        //
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        Vite::prefetch(concurrency: 3);
        Event::listen(TransactionChanged::class, CheckBudgetThresholds::class);

        /* ★ TransferPolicy — المسار يمر عبر Gate::authorize في المتحكم */
        Gate::policy(Transfer::class, TransferPolicy::class);

        /* ★ FinancialGoalPolicy — عزل أهداف كل مستخدم */
        Gate::policy(FinancialGoal::class, FinancialGoalPolicy::class);

        /* ★ RecurringPolicy — عزل التزامات كل مستخدم (قواعد واستحقاقات) */
        Gate::policy(RecurringRule::class, RecurringRulePolicy::class);
        Gate::policy(RecurringOccurrence::class, RecurringOccurrencePolicy::class);
    }
}
