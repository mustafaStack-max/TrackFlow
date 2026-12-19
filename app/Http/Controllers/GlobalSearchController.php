<?php

namespace App\Http\Controllers;

use App\Models\Account;
use App\Models\Category;
use App\Models\FinancialGoal;
use App\Models\Transaction;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;

/**
 * ★ البحث الشامل (Ctrl+K) — النتائج الحقيقية للوحة البحث.
 *
 * كل الاستعلامات محصورة بالمستخدم الحالي ومرتبة بالأحدث؛ عمليات بحث
 * خفيفة الحمل (LIKE) على الوصف/الاسم مع حدود صارمة لكل نوع، فالنتائج
 * هنا موجّه تنقّل لا إحصاء كامل — كل صف يكفيه مفتاح رابط + عنوان + سطر ثانوي.
 */
class GlobalSearchController extends Controller
{
    public function __invoke(Request $request): JsonResponse
    {
        $q = trim((string) $request->query('q', ''));

        if (mb_strlen($q) < 2) {
            return response()->json(['results' => []]);
        }

        $like = '%' . str_replace(['%', '_'], ['\\%', '\\_'], $q) . '%';

        $user = $request->user();

        /* المعاملات: الأحدث أولًا — أقصى 5 */
        $transactions = Transaction::where('user_id', $user->id)
            ->where(fn ($query) => $query
                ->where('description', 'like', $like)
                ->orWhere('notes', 'like', $like))
            ->with('category')
            ->orderByDesc('transaction_date')
            ->limit(5)
            ->get(['id', 'uuid', 'category_id', 'type', 'description', 'amount', 'transaction_date'])
            ->map(fn ($t) => [
                'kind' => 'transaction',
                'title' => $t->description ?? 'معاملة بلا وصف',
                'subtitle' => sprintf(
                    '%s · %s MAD',
                    $t->type === 'income' ? 'دخل' : 'مصروف',
                    number_format((float) $t->amount, 2)
                ),
                'href' => '/transactions?uuid=' . $t->uuid,
                'date' => optional($t->transaction_date)->format('Y-m-d'),
            ]);

        /* الحسابات: أقصى 3 */
        $accounts = Account::where('user_id', $user->id)
            ->where('name', 'like', $like)
            ->orderBy('name')
            ->limit(3)
            ->get(['id', 'name', 'type'])
            ->map(fn ($a) => [
                'kind' => 'account',
                'title' => $a->name,
                'subtitle' => 'حساب · ' . $this->typeLabel($a->type),
                'href' => '/accounts?focus=' . $a->id,
                'date' => null,
            ]);

        /* الفئات: أقصى 3 — الخاصة بالمستخدم أو النظامية معًا */
        $categories = Category::where(function ($query) use ($user, $like) {
            $query->where(function ($q) use ($user, $like) {
                $q->where('user_id', $user->id)->where('name', 'like', $like);
            })->orWhere(function ($q) use ($like) {
                $q->where('is_system', true)->where('name', 'like', $like);
            });
        })
            ->orderBy('name')
            ->limit(3)
            ->get(['id', 'name', 'is_system'])
            ->map(fn ($c) => [
                'kind' => 'category',
                'title' => $c->name,
                'subtitle' => $c->is_system ? 'فئة نظامية' : 'فئة شخصية',
                'href' => '/categories?focus=' . $c->id,
                'date' => null,
            ]);

        /* الأهداف المالية: أقصى 3 */
        $goals = FinancialGoal::where('user_id', $user->id)
            ->where(fn ($query) => $query
                ->where('name', 'like', $like)
                ->orWhere('notes', 'like', $like))
            ->orderByDesc('created_at')
            ->limit(3)
            ->get(['uuid', 'name', 'target_amount', 'saved_amount', 'deadline'])
            ->map(fn ($g) => [
                'kind' => 'goal',
                'title' => $g->name,
                'subtitle' => sprintf(
                    'هدف · %s / %s MAD',
                    number_format((float) $g->saved_amount, 0),
                    number_format((float) $g->target_amount, 0)
                ),
                'href' => '/goals?focus=' . $g->uuid,
                'date' => optional($g->deadline)->format('Y-m-d'),
            ]);

        return response()->json([
            'results' => $transactions
                ->concat($accounts)
                ->concat($categories)
                ->concat($goals)
                ->values()
                ->all(),
        ]);
    }

    private function typeLabel(string $type): string
    {
        return match ($type) {
            'cash' => 'نقدية',
            'bank' => 'بنك',
            'card' => 'بطاقة',
            'savings' => 'توفير',
            default => 'أخرى',
        };
    }
}
