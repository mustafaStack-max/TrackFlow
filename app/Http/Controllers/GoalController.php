<?php

namespace App\Http\Controllers;

use App\Http\Requests\ContributeGoalRequest;
use App\Http\Requests\GoalRequest;
use App\Models\Account;
use App\Models\FinancialGoal;
use App\Services\GoalService;
use Illuminate\Http\Request;
use Inertia\Inertia;

class GoalController extends Controller
{
    public function __construct(protected GoalService $service)
    {
        //
    }

    public function index(Request $request)
    {
        $this->authorize('viewAny', FinancialGoal::class);

        $user = $request->user();
        $summary = $this->service->buildSummary($user);

        return Inertia::render('Goals', [
            'goals' => $summary['items'],
            'totals' => $summary['totals'],
            'accounts' => Account::where('user_id', $user->id)
                ->where('is_active', true)
                ->orderBy('name')
                ->get(['id', 'name', 'type', 'color_hex'])
                ->map(fn ($a) => [
                    'id' => $a->id,
                    'name' => $a->name,
                    'type' => $a->type,
                    'color_hex' => $a->color_hex,
                ]),
        ]);
    }

    public function store(GoalRequest $request)
    {
        $this->authorize('create', FinancialGoal::class);

        $validated = $request->validated();
        $saved = (float) ($validated['saved_amount'] ?? 0);
        $target = (float) $validated['target_amount'];

        // هدف يبدأ مكتملًا إذا كان المدخر يغطي المستهدف منذ الإنشاء
        $completedAt = $saved >= $target && $target > 0 ? now() : null;

        FinancialGoal::create([
            'user_id' => $request->user()->id,
            'account_id' => $validated['account_id'] ?? null,
            'name' => $validated['name'],
            'target_amount' => $target,
            'saved_amount' => $saved,
            'deadline' => $validated['deadline'] ?? null,
            'color_hex' => $validated['color_hex'] ?? null,
            'notes' => $validated['notes'] ?? null,
            'completed_at' => $completedAt,
        ]);

        return back()->with('success', 'تم إنشاء الهدف بنجاح');
    }

    public function update(GoalRequest $request, FinancialGoal $goal)
    {
        $this->authorize('update', $goal);

        $validated = $request->validated();
        $saved = (float) ($validated['saved_amount'] ?? 0);
        $target = (float) $validated['target_amount'];

        $goal->fill([
            'account_id' => $validated['account_id'] ?? null,
            'name' => $validated['name'],
            'target_amount' => $target,
            'saved_amount' => $saved,
            'deadline' => $validated['deadline'] ?? null,
            'color_hex' => $validated['color_hex'] ?? null,
            'notes' => $validated['notes'] ?? null,
        ]);

        // إعادة تقييم الإكمال: تعديل الأرقام قد يكمل الهدف أو يفتحه مجددًا
        if ($goal->completed_at === null && $saved >= $target) {
            $goal->completed_at = now();
        } elseif ($goal->completed_at !== null && $saved < $target) {
            $goal->completed_at = null;
        }

        $goal->save();

        return back()->with('success', 'تم تحديث الهدف');
    }

    /**
     * ★ إيداع سريع — يزيد saved_amount ويكمل الهدف تلقائيًا عند البلاغ.
     */
    public function contribute(ContributeGoalRequest $request, FinancialGoal $goal)
    {
        $this->authorize('update', $goal);

        if ($goal->completed_at !== null) {
            return back()->withErrors(['amount' => 'هذا الهدف مكتمل بالفعل.']);
        }

        $this->service->contribute($goal, (float) $request->validated()['amount']);

        return back()->with('success', 'تمت إضافة الإيداع بنجاح');
    }

    public function destroy(Request $request, FinancialGoal $goal)
    {
        $this->authorize('delete', $goal);

        $goal->delete();

        return back()->with('success', 'تم حذف الهدف');
    }
}
