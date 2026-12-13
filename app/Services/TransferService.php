<?php

namespace App\Services;

use App\Models\Account;
use App\Models\Transfer;
use App\Models\User;
use Exception;
use Illuminate\Support\Facades\DB;

/**
 * ★ منطق التحويلات بين الحسابات.
 *
 * قاعدة الأرصدة (نفس فلسفة TransactionService المُتحققة):
 *   المصدر: −(amount + fee) | المستقبِل: +amount
 *
 * العزل الإحصائي مقصود: التحويل لا يُنشئ أي سجل في جدول transactions،
 * فلا يدخل الاستهلاك الشهري/الميزانيات/التحليلات/الوكيل أبدًا.
 * الأرصدة وحدها تتأثر، لذا "الثروة الإجمالية" (Σ balance) محفوظة عدا الرسوم.
 */
class TransferService
{
    public function create(User $user, array $data): Transfer
    {
        return DB::transaction(function () use ($user, $data) {
            $data = $this->normalize($data);

            /* قفل الصفين قبل التحقق — بنفس ترتيب معرف الحساب دائمًا لتفادي deadlock */
            [$from, $to] = $this->lockPair(
                $user,
                (int) $data['from_account_id'],
                (int) $data['to_account_id']
            );

            $amount = (float) $data['amount'];
            $fee = (float) ($data['fee'] ?? 0);
            $totalOut = $amount + $fee;

            if ((float) $from->balance < $totalOut) {
                throw new Exception('رصيد الحساب المصدر غير كافٍ لإتمام التحويل.');
            }

            $from->decrement('balance', $totalOut);
            $to->increment('balance', $amount);

            return $user->transfers()->create($data);
        });
    }

    public function update(Transfer $transfer, array $data): Transfer
    {
        return DB::transaction(function () use ($transfer, $data) {
            $user = $transfer->user;
            $data = $this->normalize($data);

            /* 1) إرجاع أثر النسخة القديمة بالكامل */
            $this->revertEffects($user, $transfer);

            /* 2) تطبيق النسخة الجديدة (تحقق + قفل) */
            [$from, $to] = $this->lockPair(
                $user,
                (int) $data['from_account_id'],
                (int) $data['to_account_id']
            );

            $amount = (float) $data['amount'];
            $fee = (float) ($data['fee'] ?? 0);
            $totalOut = $amount + $fee;

            if ((float) $from->balance < $totalOut) {
                throw new Exception('رصيد الحساب المصدر غير كافٍ لإتمام التحويل.');
            }

            $from->decrement('balance', $totalOut);
            $to->increment('balance', $amount);

            $transfer->update($data);

            return $transfer;
        });
    }

    /**
     * تطبيع قيم الإدخال قبل الوصول لقاعدة البيانات.
     */
    protected function normalize(array $data): array
    {
        /* fee=null (واجهة تُرسل null للحقول الفارغة) يكسر NOT NULL */
        if (array_key_exists('fee', $data) && $data['fee'] === null) {
            $data['fee'] = 0;
        }
        if (array_key_exists('fee', $data) && $data['fee'] !== null) {
            $data['fee'] = (float) $data['fee'];
        }

        if (($data['description'] ?? null) === null) {
            $data['description'] = null;
        }

        return $data;
    }

    public function delete(Transfer $transfer): void
    {
        DB::transaction(function () use ($transfer) {
            $this->revertEffects($transfer->user, $transfer);
            $transfer->delete();
        });
    }

    /**
     * إرجاع أثر تحويل على الحسابين (عند التعديل/الحذف).
     */
    protected function revertEffects(User $user, Transfer $transfer): void
    {
        [$from, $to] = $this->lockPair(
            $user,
            (int) $transfer->from_account_id,
            (int) $transfer->to_account_id
        );

        $amount = (float) $transfer->amount;
        $fee = (float) ($transfer->fee ?: 0);

        /* المستقبِل: رصيده سيصبح بالسالب لو أعادنا المبلغ */
        if ((float) $to->balance < $amount) {
            throw new Exception('تعذر التراجع؛ رصيد الحساب المستقبِل سيصبح بالسالب.');
        }

        $to->decrement('balance', $amount);
        $from->increment('balance', $amount + $fee);
    }

    /**
     * قفل زوج الحسابات بترتيب معرف ثابت (id الأصغر أولًا) لتفادي deadlock.
     * الإرجاع دائمًا [from, to] بترتيب الطلب.
     */
    protected function lockPair(User $user, int $fromId, int $toId): array
    {
        if ($fromId === $toId) {
            throw new Exception('لا يمكن التحويل إلى نفس الحساب.');
        }

        $lock = fn (int $id) => $user->accounts()->lockForUpdate()->findOrFail($id);

        /* قفل الأصغر أولًا كيفما كان دوره (مصدر/مستقبِل)، والإرجاع بترتيب الطلب */
        [$low, $high] = $fromId < $toId ? [$fromId, $toId] : [$toId, $fromId];
        $locked = [$low => $lock($low), $high => $lock($high)];

        return [$locked[$fromId], $locked[$toId]];
    }
}
