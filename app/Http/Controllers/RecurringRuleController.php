<?php

namespace App\Http\Controllers;

use App\Http\Requests\RecurringRuleRequest;
use App\Models\Account;
use App\Models\Category;
use App\Models\RecurringOccurrence;
use App\Models\RecurringRule;
use App\Services\RecurringRuleService;
use App\Support\RecurringDateCalculator;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Illuminate\Validation\Rule;
use Throwable;

class RecurringRuleController extends Controller
{
    public function __construct(protected RecurringRuleService $service)
    {
        //
    }

    /* ================================================================
     * الصفحة (§11) — قائمة + ملخص + صندوق المراجعة + مقترحات
     * ================================================================ */

    public function index(Request $request)
    {
        $this->authorize('viewAny', RecurringRule::class);

        $user = $request->user();
        $summary = $this->service->buildSummary($user);

        /* ★ صندوق «تحتاج إجراءك»: pending + needs_review + failed —
         * عدّاد الاستحقاقات التي تحتاج مراجعة يظهر في الصفحة دائمًا،
         * لا في إشعار عابر (D6). */
        $occurrences = RecurringOccurrence::forUser($user->id)
            ->needsAction()
            ->with('rule:id,uuid,name,type')
            ->orderBy('due_date')
            ->limit(50)
            ->get()
            ->map(fn (RecurringOccurrence $occ) => [
                'id' => $occ->id,
                'due_date' => $occ->due_date->toDateString(),
                'status' => $occ->status,
                'amount' => (float) $occ->amount_snapshot,
                'currency' => $occ->currency_snapshot,
                'type' => $occ->type_snapshot,
                'account_name' => $occ->account_name_snapshot,
                'category_name' => $occ->category_name_snapshot,
                'failure_reason' => $occ->failure_reason,
                'can_approve' => $occ->isApprovable(),
                'can_skip' => $occ->isSkippable(),
                'rule' => $occ->rule ? [
                    'id' => $occ->rule->id,
                    'uuid' => $occ->rule->uuid,
                    'name' => $occ->rule->name,
                    'type' => $occ->rule->type,
                ] : null,
            ]);

        return Inertia::render('Recurring', [
            'rules' => $summary['items'],
            'totals' => $summary['totals'],
            'occurrences' => $occurrences,
            'accounts' => Account::where('user_id', $user->id)
                ->where('is_active', true)
                ->orderBy('name')
                ->get(['id', 'name', 'type', 'color_hex', 'currency'])
                ->map(fn ($a) => [
                    'id' => $a->id,
                    'name' => $a->name,
                    'type' => $a->type,
                    'color_hex' => $a->color_hex,
                    'currency' => $a->currency,
                ]),
            'categories' => Category::forUserWithUsage($user)
                ->orderBy('name')
                ->get(['id', 'name', 'color_hex'])
                ->map(fn ($c) => [
                    'id' => $c->id,
                    'name' => $c->name,
                    'color_hex' => $c->color_hex,
                    'usage_90d' => (int) $c->usage_90d,
                    'last_used_at' => $c->last_used_at,
                ]),
            'suggestions' => $this->service->suggestions($user),
        ]);
    }

    /* ================================================================
     * CRUD
     * ================================================================ */

    public function store(RecurringRuleRequest $request)
    {
        $this->authorize('create', RecurringRule::class);

        $rule = $this->service->create($request->user(), $request->validated());

        return back()->with([
            'success' => true,
            'message' => "تم إنشاء التزام «{$rule->name}» — أول استحقاق {$rule->next_due_at->toDateString()}.",
        ]);
    }

    /* ★ الربط الضمني: معامل المتحكم يجب أن يحمل اسم بارامتر المسار
     * {recurring} — وإلا يُحقن نموذج فارغ (user_id=null) فيرفض
     * الـ Policy الطلب بـ 403 خاطئ. */

    public function update(RecurringRuleRequest $request, RecurringRule $recurring)
    {
        $this->authorize('update', $recurring);

        $updated = $this->service->update($recurring, $request->validated());

        return back()->with([
            'success' => true,
            'message' => "تم تحديث التزام «{$updated->name}» — يسري على الاستحقاقات القادمة فقط.",
        ]);
    }

    public function destroy(Request $request, RecurringRule $recurring)
    {
        $this->authorize('delete', $recurring);

        $this->service->delete($recurring);

        return back()->with([
            'success' => true,
            'message' => 'تم حذف الالتزام — المعاملات المسجلة سابقًا تبقى كما هي.',
        ]);
    }

    /* ================================================================
     * إيقاف / استئناف (D3)
     * ================================================================ */

    public function toggle(Request $request, RecurringRule $recurring)
    {
        $this->authorize('update', $recurring);

        // الاستئناف قرار مستخدم — لكن لا استئناف لحساب/فئة معطلة:
        // سيُعلَّق فورًا في أول تشغيل، فنخبره الآن مباشرة.
        if (! $recurring->is_active) {
            try {
                $this->service->assertAccountAndCategoryAreUsable(
                    $request->user(),
                    $recurring->account_id,
                    $recurring->category_id,
                );
            } catch (Throwable $e) {
                return back()->with([
                    'success' => false,
                    'message' => 'لا يمكن الاستئناف: الحساب أو الفئة المرتبطة غير صالحة الآن.',
                ]);
            }
        }

        $updated = $this->service->toggle($recurring);

        $message = $updated->is_active
            ? "تم استئناف «{$updated->name}» — ستُعالج الاستحقاقات الفائتة وفق سياسة المراجعة."
            : "تم إيقاف «{$updated->name}» مؤقتًا — لن يُسجَّل شيء جديد حتى الاستئناف.";

        return back()->with(['success' => true, 'message' => $message]);
    }

    /* ================================================================
     * JSON — المقترحات + معاينة المواعيد (§7.2)
     * ================================================================ */

    public function suggestions(Request $request)
    {
        $this->authorize('viewAny', RecurringRule::class);

        return response()->json([
            'suggestions' => $this->service->suggestions($request->user()),
        ]);
    }

    /** معاينة «أقرب 3 مواعيد» من PHP حصرًا — لا حساب JS مستقل. */
    public function preview(Request $request)
    {
        $this->authorize('viewAny', RecurringRule::class);

        $validated = $request->validate([
            'frequency' => ['required', Rule::in(RecurringDateCalculator::FREQUENCIES)],
            'start_date' => ['nullable', 'date'],
            'end_date' => ['nullable', 'date', 'after_or_equal:start_date'],
        ]);

        return response()->json([
            'dates' => $this->service->previewDates(
                $validated['frequency'],
                $validated['start_date'] ?? null,
                $validated['end_date'] ?? null,
            ),
        ]);
    }
}
