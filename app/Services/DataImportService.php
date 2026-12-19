<?php

namespace App\Services;

use App\Models\Account;
use App\Models\Budget;
use App\Models\Category;
use App\Models\Transaction;
use App\Models\Transfer;
use App\Models\User;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

/**
 * ★ استيراد نسخة احتياطية — بناء الأرصدة من التاريخ لا من الملف.
 *
 * المشكلة القديمة: كان الاستيراد ينسخ عمود balance من الملف كما هو
 * وينشئ المعاملات عبر Transaction::updateOrCreate متجاوزًا
 * TransactionService — فيصبح رصيد الحساب رقًما ميتًا لا يعكس المعاملات،
 * وأول معاملة يدوية بعده تفسد "خط الرصيد" إلى الأبد.
 *
 * المسار الصحيح (نفس فلسفة الخدمات اليدوية):
 * 1. الحسابات تُستورد برصيد 0 (بيانات وصفية فقط: الاسم/النوع/العملة...).
 * 2. المعاملات والتحويلات تُستورد كصفوف خام بأحداثها التاريخية.
 * 3. الرصيد يُعاد بناؤه = Σ المعاملات (دخل−مصروف) + أثر التحويلات
 *    (−amount−fee للمصدر / +amount للمستقبِل).
 * 4. الفرق بين رصيد الملف والرصيد المبني يُدرج كمعاملة "تسوية استيراد"
 *    بتاريخ أقدم من كل شيء — فيبقى رصيد الملف محترَمًا وكذوب التاريخ
 *    دقيقًا في آن واحد، وأي تعديل/حذف لاحق يعمل بالمنطق نفسه.
 */
class DataImportService
{
    public function import(User $user, array $payload): void
    {
        // ✅ تنظيف المفاتيح من المسافات الزائدة
        $payload = $this->normalizeKeys($payload);

        DB::transaction(function () use ($user, $payload) {
            $categoryMap = $this->importCategories($user, $payload['categories'] ?? []);
            $accountMap  = $this->importAccounts($user, $payload['accounts'] ?? []);

            $this->importTransactions($user, $payload['transactions'] ?? [], $accountMap, $categoryMap);
            $this->importTransfers($user, $payload['transfers'] ?? [], $accountMap);
            $this->importBudgets($user, $payload['budgets'] ?? [], $categoryMap);

            /* ★ قلب الإصلاح: الأرصدة تُشتق من التاريخ المستورد */
            $this->rebuildBalances($user, $accountMap, $payload['accounts'] ?? []);
        });
    }

    /**
     * تنظيف جميع المفاتيح في المصفوفة من المسافات الزائدة
     */
    private function normalizeKeys(array $data): array
    {
        $clean = [];
        foreach ($data as $key => $value) {
            $cleanKey = trim((string) $key);
            if (is_array($value)) {
                // إذا كانت مصفوفة رقمية (list)، نطبق التنظيف على كل عنصر
                if (array_is_list($value)) {
                    $clean[$cleanKey] = array_map(fn($item) => is_array($item) ? $this->normalizeKeys($item) : $item, $value);
                } else {
                    $clean[$cleanKey] = $this->normalizeKeys($value);
                }
            } else {
                $clean[$cleanKey] = is_string($value) ? trim($value) : $value;
            }
        }
        return $clean;
    }

    private function importCategories(User $user, array $categories): array
    {
        $map = [];

        foreach ($categories as $cat) {
            $cat = $this->normalizeKeys($cat); // حماية إضافية
            $oldId = $cat['id'] ?? null;
            $name = $cat['name'] ?? null;
            $isSystem = (int)($cat['is_system'] ?? 0) === 1; // ✅ تحقق صارم

            if (!$name || !$oldId) continue;

            if ($isSystem) {
                // ✅ التصنيفات النظامية: نبحث عنها في قاعدة البيانات بالاسم
                $systemCat = Category::where('name', $name)
                    ->where('is_system', true)
                    ->first();

                if ($systemCat) {
                    // نربط الـ ID القديم بالـ ID الحقيقي في قاعدة بياناتنا
                    $map[$oldId] = $systemCat->id;
                } else {
                    // التصنيف النظامي غير موجود في قاعدتنا (حالة نادرة)
                    Log::warning("System category not found in DB: {$name}");
                    $map[$oldId] = null;
                }
                continue;
            }

            // ✅ التصنيفات الشخصية: نبحث عنها بالاسم + المستخدم الحالي
            $existing = Category::where('name', $name)
                ->where('user_id', $user->id)
                ->where('is_system', false)
                ->first();

            if ($existing) {
                $existing->update([
                    'icon' => $cat['icon'] ?? $existing->icon,
                    'color_hex' => $cat['color_hex'] ?? $existing->color_hex,
                ]);
                $map[$oldId] = $existing->id;
            } else {
                $newCat = Category::create([
                    'user_id' => $user->id,
                    'name' => $name,
                    'icon' => $cat['icon'] ?? 'default',
                    'color_hex' => $cat['color_hex'] ?? '#00e676',
                    'is_system' => false,
                ]);
                $map[$oldId] = $newCat->id;
            }
        }

        return $map;
    }

    /**
     * ★ الحسابات تُستورد بلا رصيد — البيانات الوصفية فقط.
     * balance الملف يُستخدم لاحقًا كهدف للتسوية الافتتاحية في rebuildBalances.
     */
    private function importAccounts(User $user, array $accounts): array
    {
        $map = [];

        foreach ($accounts as $acc) {
            $acc = $this->normalizeKeys($acc);
            $oldId = $acc['id'] ?? null;
            $uuid = $acc['uuid'] ?? null;

            if (!$oldId || !$uuid) continue;

            $existing = Account::where('uuid', $uuid)
                ->where('user_id', $user->id)
                ->first();

            /* لا balance هنا — الرصيد يُبنى من التاريخ بعد الاستيراد */
            $accountData = [
                'name' => $acc['name'],
                'type' => $acc['type'],
                'currency' => $acc['currency'] ?? 'MAD',
                'color_hex' => $acc['color_hex'] ?? '#00e676',
                'is_active' => $acc['is_active'] ?? true,
            ];

            if ($existing) {
                $existing->update($accountData);
                $map[$oldId] = $existing->id;
            } else {
                $newAcc = Account::create(array_merge($accountData, [
                    'uuid' => $uuid,
                    'user_id' => $user->id,
                    'balance' => 0,
                ]));
                $map[$oldId] = $newAcc->id;
            }
        }

        return $map;
    }

    private function importTransactions(User $user, array $transactions, array $accountMap, array $categoryMap): void
    {
        foreach ($transactions as $tx) {
            $tx = $this->normalizeKeys($tx);
            $oldAccountId = $tx['account_id'] ?? null;
            $oldCategoryId = $tx['category_id'] ?? null;

            $newAccountId = $accountMap[$oldAccountId] ?? null;
            $newCategoryId = $categoryMap[$oldCategoryId] ?? null;

            // ✅ تخطي المعاملة إذا لم نتمكن من ربطها بحساب أو تصنيف صحيح
            if (!$newAccountId || !$newCategoryId) {
                Log::warning("Skipping transaction due to missing relation: " . ($tx['description'] ?? 'unknown'));
                continue;
            }

            $txData = [
                'user_id' => $user->id,
                'account_id' => $newAccountId,
                'category_id' => $newCategoryId,
                'type' => $tx['type'] ?? 'expense',
                'description' => $tx['description'] ?? null,
                'amount' => $tx['amount'] ?? 0,
                'currency' => $tx['currency'] ?? 'MAD',
                'transaction_date' => $tx['transaction_date'] ?? now(),
                'notes' => $tx['notes'] ?? null,
                'receipt_url' => $tx['receipt_url'] ?? null,
                'location' => $tx['location'] ?? null,
                'payment_method' => $tx['payment_method'] ?? 'cash',
                'tags' => $tx['tags'] ?? null,
            ];

            Transaction::updateOrCreate(
                ['uuid' => $tx['uuid']],
                $txData
            );
        }
    }

    /**
     * ★ استيراد التحويلات — الربط عبر خريطة الحسابات القديمة→الجديدة.
     * صفوف خام مثل المعاملات؛ أثرها على الأرصدة يُحسب في rebuildBalances.
     */
    private function importTransfers(User $user, array $transfers, array $accountMap): void
    {
        foreach ($transfers as $tr) {
            $tr = $this->normalizeKeys($tr);
            $oldFrom = $tr['from_account_id'] ?? null;
            $oldTo = $tr['to_account_id'] ?? null;

            $newFrom = $accountMap[$oldFrom] ?? null;
            $newTo = $accountMap[$oldTo] ?? null;

            if (!$newFrom || !$newTo) {
                Log::warning("Skipping transfer due to missing account relation: " . ($tr['description'] ?? 'unknown'));
                continue;
            }

            $data = [
                'user_id' => $user->id,
                'from_account_id' => $newFrom,
                'to_account_id' => $newTo,
                'amount' => $tr['amount'] ?? 0,
                'fee' => $tr['fee'] ?? 0,
                'currency' => $tr['currency'] ?? 'MAD',
                'description' => $tr['description'] ?? null,
                'transfer_date' => $tr['transfer_date'] ?? now(),
            ];

            Transfer::updateOrCreate(
                ['uuid' => $tr['uuid']],
                $data
            );
        }
    }

    private function importBudgets(User $user, array $budgets, array $categoryMap): void
    {
        foreach ($budgets as $budget) {
            $budget = $this->normalizeKeys($budget);
            $oldCategoryId = $budget['category_id'] ?? null;

            // الميزانية قد تكون شاملة (category_id = null)
            $newCategoryId = null;
            if ($oldCategoryId !== null) {
                $newCategoryId = $categoryMap[$oldCategoryId] ?? null;
                if (!$newCategoryId) continue;
            }

            $budgetData = [
                'user_id' => $user->id,
                'category_id' => $newCategoryId,
                'name' => $budget['name'] ?? null,
                'amount' => $budget['amount'] ?? 0,
                'period' => $budget['period'] ?? 'monthly',
                'rollover_enabled' => (bool)($budget['rollover_enabled'] ?? false),
                'warn_pct' => $budget['warn_pct'] ?? 80,
                'critical_pct' => $budget['critical_pct'] ?? 100,
                'starts_at' => $budget['starts_at'] ?? null,
                'ends_at' => $budget['ends_at'] ?? null,
                'is_active' => (bool)($budget['is_active'] ?? true),
            ];

            Budget::updateOrCreate(
                ['uuid' => $budget['uuid']],
                $budgetData
            );
        }
    }

    /**
     * ★ إعادة بناء أرصدة الحسابات من التاريخ المستورد.
     *
     * لكل حساب: الرصيد المبني = Σ(دخل−مصروف المعاملات)
     *                            + Σ(تحويلات واردة−صادرة مع رسومها).
     * ثم الفرق عن رصيد الملف يُدرج كمعاملة "تسوية استيراد" بتاريخ
     * أقدم من أقدم معاملة مستوردة — كأنها "رصيد ما قبل التاريخ المسجل".
     */
    private function rebuildBalances(User $user, array $accountMap, array $rawAccounts): void
    {
        $earliest = $this->earliestImportedDate($user);

        /* رصيد الملف لكل حساب جديد عبر خريطة oldId→newId */
        $fileBalances = [];
        foreach ($rawAccounts as $acc) {
            $acc = $this->normalizeKeys($acc);
            $oldId = $acc['id'] ?? null;
            $newId = $accountMap[$oldId] ?? null;
            if ($newId !== null) {
                $fileBalances[$newId] = (float) ($acc['balance'] ?? 0);
            }
        }

        $accounts = Account::where('user_id', $user->id)
            ->whereIn('id', array_values($accountMap))
            ->get()
            ->keyBy('id');

        foreach ($accounts as $account) {
            $built = (float) $user->transactions()
                ->where('account_id', $account->id)
                ->sum(DB::raw("CASE WHEN type = 'income' THEN amount ELSE -amount END"));

            $built += (float) $user->transfers()
                ->where('to_account_id', $account->id)
                ->sum('amount');

            $built -= (float) $user->transfers()
                ->where('from_account_id', $account->id)
                ->sum(DB::raw('amount + fee'));

            $target = $fileBalances[$account->id] ?? 0.0;
            $delta = round($target - $built, 2);

            /* التسوية الافتتاحية — فقط حين يفرق التاريخ عن رصيد الملف */
            if (abs($delta) >= 0.01) {
                Transaction::create([
                    'user_id' => $user->id,
                    'account_id' => $account->id,
                    'category_id' => null,
                    'type' => $delta > 0 ? 'income' : 'expense',
                    'description' => 'تسوية استيراد — رصيد ما قبل التاريخ المسجل',
                    'amount' => abs($delta),
                    'currency' => $account->currency,
                    'transaction_date' => $earliest->copy()->subDay()->startOfDay(),
                    'payment_method' => 'other',
                    'notes' => 'معاملة افتتاحية يولدها الاستيراد ليطابق الرصيد تاريخ المعاملات.',
                ]);
            }

            $account->update(['balance' => $target]);
        }
    }

    /**
     * أقدم تاريخ بين المعاملات والتحويلات المستوردة — تاريخ التسوية قبله بيوم.
     */
    private function earliestImportedDate(User $user): Carbon
    {
        $txMin = $user->transactions()->min('transaction_date');
        $trMin = $user->transfers()->min('transfer_date');

        $min = collect([$txMin, $trMin])->filter()->min();

        return $min ? Carbon::parse($min) : now();
    }
}
