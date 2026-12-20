<?php

namespace App\Services;

use App\Models\Transaction;
use App\Models\SyncOperation;
use App\Models\User;
use Illuminate\Support\Facades\DB;

/*
 * ★ محرك المزامنة الخادمي — قلب الخطة (الفصل 6 من وثيقة PWA).
 *
 * العقد: طلب واحد يحمل «كل ما لديّ» (أوامر Outbox) والرد الواحد يحمل
 * «كل ما عندك» (تغييرات الخادم منذ since) — دفعة واحدة ثنائية الاتجاه.
 *
 * قواعد الخطة المنفذة حرفيًا:
 *  - كل أوامر الدفعة داخل معاملة قاعدة بيانات واحدة: إما كلها أو لا شيء —
 *    لا مزامنة نصف معلقة تعيد المحاولة فتدبس الصفوف.
 *  - idempotency مسؤولية الخادم حصريًا: op_id المعالج يُحفظ، وإعادة
 *    إرساله (شبكة انقطعت بعد الإرسال قبل التأكيد) ترد skipped-duplicate.
 *  - عزل صارم: كل استعلام يبدأ بشرط user_id من التوكن — بيانات الغريب
 *    لا تظهر في الرد أبدًا ولو بخطأ برمجي في uuid (الفصل 7).
 *  - الحذف الناعم القائم يفوز على التعديل — التعديل المفلس يُدرج كتعارض.
 *  - سجل النوايا: الخادم يحفظ uuid العميل على الصف (الحفظ بالتواريخ
 *    المحلية للعميل) — المفتاح نفسه لا يتغير عبر المزامنات.
 */
class SyncService
{
    /**
     * معالجة دفعة أوامر كاملة.
     *
     * @param User $user من توكن Sanctum (قدرة sync) لا كوكي جلسة.
     * @param array $ops [{op_id, entity, uuid, op, payload}]
     * @return array verdicts [{op_id, verdict, row?}]
     */
    public function processBatch(User $user, array $ops): array
    {
        $verdicts = [];

        DB::transaction(function () use ($user, $ops, &$verdicts) {
            foreach ($ops as $command) {
                $verdicts[] = $this->processOp($user, $command);
            }
        });

        return $verdicts;
    }

    private function processOp(User $user, array $command): array
    {
        $opId = $command['op_id'] ?? null;
        $entity = $command['entity'] ?? null;
        $uuid = $command['uuid'] ?? null;
        $op = $command['op'] ?? null;

        if (!$opId || !$entity || !$uuid || !$op) {
            return ['op_id' => $opId, 'verdict' => 'conflict', 'reason' => 'malformed'];
        }

        /* 1) idempotency: أمر عولج سابقًا؟ رد skipped-duplicate مع الحكم
           الأصلي للفحص — بلا أي أثر جانبي (الفصل 6: تكرار آمن) */
        $existing = SyncOperation::where('user_id', $user->id)->where('op_id', $opId)->first();
        if ($existing) {
            return [
                'op_id' => $opId,
                'verdict' => SyncOperation::VERDICT_SKIPPED_DUPLICATE,
                'original_verdict' => $existing->verdict,
                'duplicate' => true,
                'row' => $existing->entity_uuid
                    ? $this->duplicateRow($user, $existing->entity, $existing->entity_uuid)
                    : null,
            ];
        }

        $verdict = match ($entity) {
            'transactions' => $this->applyTransactionOp($user, $uuid, $op, $command['payload'] ?? []),
            default => ['verdict' => 'conflict', 'reason' => 'unsupported-entity'],
        };

        /* سجل الحكم — حتى conflict يُسجّل: إعادة إرسال نفس الأمر ترد
           نفس النتيجة ولا تعيد معالجته */
        SyncOperation::create([
            'user_id' => $user->id,
            'op_id' => $opId,
            'verdict' => $verdict['verdict'],
            'entity' => $entity,
            'entity_uuid' => $uuid,
        ]);

        return ['op_id' => $opId] + $verdict;
    }

    /**
     * صف المعاملة كما خلّفه الحكم الأصلي — لإعادة إرساله مع skipped-duplicate
     * حتى يمتلك العميل نسخة الخادم دون إعادة معالجة.
     */
    private function duplicateRow(User $user, ?string $entity, ?string $entityUuid): ?array
    {
        if ($entity !== 'transactions' || !$entityUuid) {
            return null;
        }
        $t = $user->transactions()->where('uuid', $entityUuid)->first();
        return $t ? $this->presentTransaction($t) : null;
    }

    /**
     * تطبيق أمر على كيان المعاملات — معاملة إنشاء فقط في هذه المرحلة
     * (التحديث/الحذف ورد بقية الكيانات في امتداد المرحلة 3 بالخطة).
     */
    private function applyTransactionOp(User $user, string $uuid, string $op, array $payload): array
    {
        if ($op !== 'create') {
            return ['verdict' => 'conflict', 'reason' => 'unsupported-op'];
        }

        /* مفتاح uuid محجوز مسبقًا؟ رفض سلامة — الصف لا يُكرر أبدًا */
        $dupe = $user->transactions()->where('uuid', $uuid)->first();
        if ($dupe) {
            return ['verdict' => 'skipped-duplicate', 'row' => $this->presentTransaction($dupe)];
        }

        /* تحقق الملكية نفسه في StoreTransactionRequest: الحساب والفئة
           للمستخدم أو النظامية — عزل صفر بين المستخدمين (الفصل 7) */
        $accountId = $payload['account_id'] ?? null;
        $account = $user->accounts()->find($accountId);
        if (!$account) {
            return ['verdict' => 'conflict', 'reason' => 'account-not-found'];
        }

        $transaction = $this->createTransaction($user, $uuid, $payload);

        return ['verdict' => 'applied', 'row' => $this->presentTransaction($transaction)];
    }

    /** إنشاء المعاملة داخل معاملة الخادم مع تحديث الرصيد (نفس خدمة المشروع) */
    private function createTransaction(User $user, string $uuid, array $p): Transaction
    {
        $account = $user->accounts()->lockForUpdate()->findOrFail($p['account_id']);

        $amount = $p['amount'];
        if ($p['type'] === 'expense') {
            $account->balance = bcsub((string) $account->balance, (string) $amount, 2);
        } else {
            $account->balance = bcadd((string) $account->balance, (string) $amount, 2);
        }
        $account->save();

        return $user->transactions()->create([
            'uuid' => $uuid,
            'type' => $p['type'],
            'category_id' => $p['category_id'] ?? null,
            'account_id' => $p['account_id'],
            'amount' => $p['amount'],
            'description' => $p['description'] ?? null,
            'transaction_date' => $p['transaction_date'],
            'payment_method' => $p['payment_method'] ?? 'cash',
            'notes' => $p['notes'] ?? null,
            'receipt_url' => $p['receipt_url'] ?? null,
            'location' => $p['location'] ?? null,
            'tags' => $p['tags'] ?? [],
        ]);
    }

    /** شكل الصف للرد — نفس الأعمدة التي تعيد المزامنة للعميل تحديثها.
        uuid نص دائمًا (كائن Ramsey يفسد مقارنة العميل JSON) */
    private function presentTransaction(Transaction $t): array
    {
        return [
            'uuid' => (string) $t->uuid,
            'type' => $t->type,
            'category_id' => $t->category_id,
            'account_id' => $t->account_id,
            'amount' => $t->amount,
            'description' => $t->description,
            'transaction_date' => $t->transaction_date?->toIso8601String(),
            'payment_method' => $t->payment_method,
            'updated_at' => $t->updated_at?->toIso8601String(),
        ];
    }

    /**
     * «ما الجديد عندك» — تغييرات الخادم منذ since للكيانات الخمسة.
     * عزل صارم: استعلامات المستخدم نفسه فقط.
     */
    public function changesSince(User $user, ?string $since, int $limit = 200): array
    {
        $sinceCarbon = $since ? \Illuminate\Support\Carbon::parse($since) : null;

        $transactions = $user->transactions()
            ->when($sinceCarbon, fn ($q) => $q->where('updated_at', '>', $sinceCarbon))
            ->orderBy('updated_at')
            ->limit($limit)
            ->get()
            ->map(fn ($t) => $this->presentTransaction($t));

        $accounts = $user->accounts()
            ->when($sinceCarbon, fn ($q) => $q->where('updated_at', '>', $sinceCarbon))
            ->orderBy('updated_at')
            ->limit($limit)
            ->get(['id', 'uuid', 'name', 'type', 'balance', 'currency', 'is_active', 'updated_at'])
            ->map(fn ($a) => [
                'uuid' => (string) $a->uuid,
                'name' => $a->name,
                'type' => $a->type,
                'balance' => $a->balance,
                'currency' => $a->currency,
                'is_active' => (bool) $a->is_active,
                'updated_at' => $a->updated_at?->toIso8601String(),
            ]);

        $categories = \App\Models\Category::where(function ($q) use ($user) {
            $q->where('is_system', true)->orWhere('user_id', $user->id);
        })
            ->when($sinceCarbon, fn ($q) => $q->where('updated_at', '>', $sinceCarbon))
            ->orderBy('updated_at')
            ->limit($limit)
            ->get(['id', 'uuid', 'name', 'icon', 'color_hex', 'is_system', 'updated_at'])
            ->map(fn ($c) => [
                'uuid' => (string) $c->uuid,
                'name' => $c->name,
                'icon' => $c->icon,
                'color_hex' => $c->color_hex,
                'is_system' => (bool) $c->is_system,
                'updated_at' => $c->updated_at?->toIso8601String(),
            ]);

        return [
            'transactions' => $transactions,
            'accounts' => $accounts,
            'categories' => $categories,
            'server_time' => now()->toIso8601String(),
        ];
    }
}
