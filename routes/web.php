<?php

use App\Http\Controllers\AccountController;
use App\Http\Controllers\AgentController;
use App\Http\Controllers\AnalyticsController;
use App\Http\Controllers\BudgetController;
use App\Http\Controllers\CategoryController;
use App\Http\Controllers\DashboardController;
use App\Http\Controllers\DrilldownController;
use App\Http\Controllers\DataBackupController;
use App\Http\Controllers\GoalController;
use App\Http\Controllers\GlobalSearchController;
use App\Http\Controllers\NotificationController;
use App\Http\Controllers\ProfileController;
use App\Http\Controllers\RecurringOccurrenceController;
use App\Http\Controllers\RecurringRuleController;
use App\Http\Controllers\SettingsController;
use App\Http\Controllers\TransactionController;
use App\Http\Controllers\TransferController;
use App\Http\Controllers\WelcomeController;
use Illuminate\Support\Facades\Route;

/*
|--------------------------------------------------------------------------
| Public Routes
|--------------------------------------------------------------------------
*/

Route::get('/', WelcomeController::class)->name('home');

/*
|--------------------------------------------------------------------------
| Authenticated Routes
|--------------------------------------------------------------------------
*/

Route::middleware('auth')->group(function () {

    /*
    |----------------------------------------------------------------------
    | Dashboard
    |----------------------------------------------------------------------
    */

    Route::get('dashboard', [DashboardController::class, 'index'])
        ->middleware('verified')
        ->name('dashboard');

    /*
    |----------------------------------------------------------------------
    | Dashboard Drill-Down — تفاصيل المعاملات خلف أي رقم في المخططات
    |----------------------------------------------------------------------
    */

    Route::get('dashboard/transactions', DrilldownController::class)
        ->middleware('verified')
        ->name('dashboard.transactions');

    /*
    |----------------------------------------------------------------------
    | Profile
    |----------------------------------------------------------------------
    */

    Route::controller(ProfileController::class)
        ->prefix('profile')
        ->name('profile.')
        ->group(function () {
            Route::get('/', 'edit')->name('edit');
            Route::patch('/', 'update')->name('update');
            Route::delete('/', 'destroy')->name('destroy');
        });

    /*
    |----------------------------------------------------------------------
    | Budgets
    |----------------------------------------------------------------------
    */

    Route::controller(BudgetController::class)
        ->prefix('budgets')
        ->name('budgets.')
        ->group(function () {
            Route::get('suggest', 'suggest')->name('suggest');
        });

    Route::resource('budgets', BudgetController::class)
        ->except(['create', 'show', 'edit']);

    /*
    |----------------------------------------------------------------------
    | Notifications
    |----------------------------------------------------------------------
    */

    Route::controller(NotificationController::class)
        ->prefix('notifications')
        ->name('notifications.')
        ->group(function () {
            Route::get('/', 'index')->name('index');
            Route::post('read-all', 'readAll')->name('readAll');
            Route::post('{notificationId}/read', 'read')->name('readOne');
        });

    /*
    |----------------------------------------------------------------------
    | Financial Goals
    |----------------------------------------------------------------------
    */

    Route::resource('goals', GoalController::class)
        ->only(['index', 'store', 'update', 'destroy'])
        ->scoped(['goal' => 'uuid']);

    // إيداع سريع في هدف — يُكمل الهدف تلقائيًا عند بلوغ المستهدف
    Route::post('goals/{goal:uuid}/contribute', [GoalController::class, 'contribute'])
        ->name('goals.contribute');

    /*
    |----------------------------------------------------------------------
    | Recurring Commitments — الالتزامات المتكررة/الثابتة
    |----------------------------------------------------------------------
    */

    // JSON قبل تعريف الـ resource (لتفادي تعارض URIs)
    Route::post('recurring/preview', [RecurringRuleController::class, 'preview'])
        ->name('recurring.preview');
    Route::get('recurring/suggestions', [RecurringRuleController::class, 'suggestions'])
        ->name('recurring.suggestions');

    Route::resource('recurring', RecurringRuleController::class)
        ->only(['index', 'store', 'update', 'destroy'])
        ->scoped(['recurring' => 'uuid']);

    Route::post('recurring/{recurring:uuid}/toggle', [RecurringRuleController::class, 'toggle'])
        ->name('recurring.toggle');

    // دورة الموافقة على الاستحقاقات — سجّل / تجاوز
    Route::post('recurring-occurrences/{occurrence}/approve', [RecurringOccurrenceController::class, 'approve'])
        ->name('recurring-occurrences.approve');
    Route::post('recurring-occurrences/{occurrence}/skip', [RecurringOccurrenceController::class, 'skip'])
        ->name('recurring-occurrences.skip');

    /*
    |----------------------------------------------------------------------
    | Analytics & Settings
    |----------------------------------------------------------------------
    */

    Route::get('analytics', [AnalyticsController::class, 'index'])
        ->name('analytics.index');

    /*
    |----------------------------------------------------------------------
    | Global Search (Ctrl+K) — بحث محلي فوري في بيانات المستخدم
    |----------------------------------------------------------------------
    */

    Route::get('search', GlobalSearchController::class)
        ->name('search');

    Route::get('settings', [SettingsController::class, 'index'])
        ->name('settings.index');

    /*
    |----------------------------------------------------------------------
    | Data Backup
    |----------------------------------------------------------------------
    */

    Route::controller(DataBackupController::class)
        ->prefix('data')
        ->name('data.')
        ->group(function () {
            Route::get('export', 'export')->name('export');
            Route::post('import', 'import')->name('import');
        });

    /*
    |----------------------------------------------------------------------
    | AI Agent
    |----------------------------------------------------------------------
    */

    Route::controller(AgentController::class)
        ->prefix('agent')
        ->name('agent.')
        ->group(function () {
            Route::get('/', 'index')->name('index');
            Route::post('/', 'create')->name('create');

            Route::get('{agent:uuid}', 'show')->name('show');
            Route::post('{agent:uuid}/chat', 'chat')->name('chat');
            Route::post('{agent:uuid}/close', 'close')->name('close');
            Route::delete('{agent:uuid}', 'destroy')->name('destroy');

            Route::prefix('actions/{token}')->group(function () {
                Route::post('approve', 'approveAction')->name('approve');
                Route::post('reject', 'rejectAction')->name('reject');
            });
        });

    /*
    |----------------------------------------------------------------------
    | Accounts / Categories / Transactions
    |----------------------------------------------------------------------
    */

    Route::resource('accounts', AccountController::class)
        ->only(['index', 'store', 'update', 'destroy'])
        ->scoped(['account' => 'uuid']);

    Route::resource('categories', CategoryController::class)
        ->only(['index', 'store', 'update', 'destroy']);

    Route::resource('transactions', TransactionController::class)
        ->only(['index', 'store', 'update', 'destroy']);

    Route::resource('transfers', TransferController::class)
        ->only(['index', 'store', 'update', 'destroy']);
});

require __DIR__ . '/auth.php';