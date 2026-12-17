<?php

namespace App\Services\Metrics;

use App\Models\User;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;


class WealthMetricsService
{
    public function __construct(
        protected FinancialMetricsService $metrics
    ) {
    }


    public function wealthFlow(User $user, Carbon $since, Carbon $until): array
    {

        /* ★ BUG-B: الحسابات المحذوفة نُزّلت من المبيان (مع رصيدها المتجمد) بينما
           «current» = مجموع النشطة فقط → تعارض أرقام. المبيان = الحسابات النشطة
           مثل DashboardService — الثروة تُقاس على العالم الحي لا الأرشيف. */
        $accounts = $user->accounts()->get();

        if ($accounts->isEmpty()) {
            return ['lines' => [], 'points' => [], 'current' => 0.0, 'start' => 0.0];
        }

        $start = $since->copy()->startOfDay();
        $end = $until->copy()->endOfDay();

        /* ★ FIX (تقرير «خط النقد −292.86 بينما الرصيد الحقيقي +89.14»):
           الحركات المؤرخة مستقبلًا (توليد الأوامر الدورية، إدخال يدوي بتاريخ
           لاحق...) أثرها مُطبّق على balance فور الإنشاء، فإذا انتهت نافذة الرسم
           قبل تاريخها انتهى الخط دون قيمتها → آخر نقطة أدنى من الرصيد الحقيقي
           بمقدارها: خط نقد «سالب» مستحيل ونمو/نسب سالبة زائفة.
           نمدّ النافذة إلى تاريخ آخر حركة فتتطابق النقطة الأخيرة مع Σ balance. */
        $latestTx = $user->transactions()->max('transaction_date');
        $latestTransfer = DB::table('transfers')
            ->where('user_id', $user->id)
            ->whereNull('deleted_at')
            ->max('transfer_date');

        foreach ([$latestTx, $latestTransfer] as $latest) {
            if ($latest === null) {
                continue;
            }

            $latestAt = Carbon::parse($latest);
            if ($latestAt->gt($end)) {
                $end = $latestAt->copy()->endOfDay();
            }
        }

   
        $allNet = $user->transactions()
            ->selectRaw("
                account_id,
                COALESCE(SUM(CASE WHEN type = 'income' THEN amount ELSE -amount END), 0) as net
            ")
            ->groupBy('account_id')
            ->pluck('net', 'account_id');

        /* ★ التحويلات تحرّك الأرصدة دون أي سجل معاملات — يجب احتسابها هنا
           وإلا اشتُقّ الرصيد الابتدائي خطأً (يظن أن الفرق كله دخل/مصروف قديم)
           وفسدت خطوط الثروة لكل الحسابات. أثرها: المصدر −(amount+fee)، المستقبِل +amount */
        $allTransferNet = $this->transferNetByAccount($user);

        $initials = [];
        foreach ($accounts as $a) {
            $initialBalance = $a->initial_balance ?? ((float) $a->balance
                - (float) ($allNet[$a->id] ?? 0)
                - (float) ($allTransferNet[$a->id] ?? 0));
            $initials[$a->id] = (float) $initialBalance;
        }

 
        $preNet = $user->transactions()
            ->where('transaction_date', '<', $start)
            ->selectRaw("
                account_id,
                COALESCE(SUM(CASE WHEN type = 'income' THEN amount ELSE -amount END), 0) as net
            ")
            ->groupBy('account_id')
            ->pluck('net', 'account_id');

        $preTransferNet = $this->transferNetByAccount($user, $start);

        $running = [];
        foreach ($accounts as $a) {
            $running[$a->id] = $initials[$a->id]
                + (float) ($preNet[$a->id] ?? 0)
                + (float) ($preTransferNet[$a->id] ?? 0);
        }

    
        $dayExpr = $this->metrics->dayExpression();

        $rows = $user->transactions()
            ->whereBetween('transaction_date', [$start, $end])
            ->selectRaw("
                {$dayExpr} as day,
                account_id,
                COALESCE(SUM(CASE WHEN type = 'income' THEN amount ELSE -amount END), 0) as net
            ")
            ->groupBy(DB::raw($dayExpr), 'account_id')
            ->get();

        $byDay = [];
        foreach ($rows as $r) {
            $byDay[$r->day][(int) $r->account_id] = (float) $r->net;
        }

        /* ★ تحويلات داخل الفترة مجمعة يوميًا — تُدمج مع byDay أسفل مثل المعاملات */
        $transferByDay = $this->transferNetByDay($user, $start, $end);
        foreach ($transferByDay as $day => $perAccount) {
            foreach ($perAccount as $accId => $net) {
                $byDay[$day][$accId] = ($byDay[$day][$accId] ?? 0) + $net;
            }
        }


        $makePoint = function (string $date) use (&$running, $accounts) {
            $point = ['date' => $date];
            $total = 0.0;
            foreach ($accounts as $a) {
                $point['acc_' . $a->id] = round($running[$a->id], 2);
                $total += $running[$a->id];
            }
            $point['total'] = round($total, 2);
            return $point;
        };

        /* ★ BUG-A (أصل تقرير المستخدم): كانت الحلقة تبدأ addDay() فتتسرب معاملات
           وتحويلات أول يوم في الفترة من خط الثروة كليًا — راتب أول الشهر يختفي
           فيتولّد «نمو» سالب زائف وأرقام ناقصة وخط نقد مسطح.
           أول نقطة الآن تُبث بعد دمج حركات أول يوم، والحلقة تستمر من الغد. */
        $points = [];

        $firstDayKey = $start->format('Y-m-d');
        $dayNets = $byDay[$firstDayKey] ?? [];
        $lastEmitted = $firstDayKey;

        /* المرساة: ثروة ما قبل أي حركة داخل الفترة — منها يُقاس النمو الكامل */
        $opening = $makePoint($firstDayKey);

        if ($dayNets) {
            foreach ($dayNets as $accId => $net) {
                if (isset($running[$accId])) {
                    $running[$accId] += $net;
                }
            }
        }

        $points[] = $makePoint($firstDayKey);

        $cursor = $start->copy()->addDay();

        while ($cursor->lte($end)) {
            $key = $cursor->format('Y-m-d');
            $dayNets = $byDay[$key] ?? [];


            if ($dayNets) {
                foreach ($dayNets as $accId => $net) {
                    if (isset($running[$accId])) {
                        $running[$accId] += $net;
                    }
                }
                $points[] = $makePoint($key);
                $lastEmitted = $key;
            }

            $cursor->addDay();
        }

        
        if ($lastEmitted !== $end->format('Y-m-d')) {
            $points[] = $makePoint($end->format('Y-m-d'));
        }

       
        $lines = $accounts->map(fn ($a) => [
            'key' => 'acc_' . $a->id,
            'name' => $a->name,
            'color' => $a->color_hex,
        ])->values()->toArray();

        $lines[] = ['key' => 'total', 'name' => 'الثروة الإجمالية', 'color' => '#ffc107'];


        $currentWealth = (float) $user->accounts()->sum('balance');

        return [
            'lines' => $lines,
            'points' => $points,
            'current' => round($currentWealth, 2),
            /* ★ المرجع الحقيقي: ثروة ما قبل أي حركة داخل الفترة (BUG-C) —
               النمو في الواجهة = current_total − start يشمل حركات أول يوم أيضًا */
            'start' => $opening['total'],
        ];
    }

    /* ═══════════════ ★ التحويلات — مساعدات صافي الأثر ═══════════════
       التحويلات تحرّك الأرصدة دون سجل معاملات؛ هذه الدوال تعوّضها هنا
       حتى تبقى خطوط الثروة صحيحة لكل حساب. الجمع في PHP (بيانات صغيرة). */

    /**
     * صافي أثر التحويلات لكل حساب — كل التواريخ أو قبل تاريخ معين.
     * أثر كل تحويل: المصدر −(amount+fee)، المستقبِل +amount.
     */
    protected function transferNetByAccount(User $user, ?Carbon $before = null): array
    {
        $q = DB::table('transfers')
            ->where('user_id', $user->id)
            ->whereNull('deleted_at');

        if ($before) {
            $q->where('transfer_date', '<', $before);
        }

        $net = [];
        foreach ($q->get(['from_account_id', 'to_account_id', 'amount', 'fee']) as $t) {
            $from = (int) $t->from_account_id;
            $to = (int) $t->to_account_id;
            $out = (float) $t->amount + (float) $t->fee;

            $net[$from] = ($net[$from] ?? 0) - $out;
            $net[$to] = ($net[$to] ?? 0) + (float) $t->amount;
        }

        return $net;
    }

    /**
     * صافي أثر التحويلات داخل الفترة مجمّعًا يوميًا: [Y-m-d][account_id] => net.
     */
    protected function transferNetByDay(User $user, Carbon $start, Carbon $end): array
    {
        $rows = DB::table('transfers')
            ->where('user_id', $user->id)
            ->whereNull('deleted_at')
            ->whereBetween('transfer_date', [$start, $end])
            ->get(['from_account_id', 'to_account_id', 'amount', 'fee', 'transfer_date']);

        $byDay = [];
        foreach ($rows as $t) {
            /* أول 10 محارف = Y-m-d بصيغة موحدة في كل القواعد المدعومة */
            $day = substr((string) $t->transfer_date, 0, 10);

            $from = (int) $t->from_account_id;
            $to = (int) $t->to_account_id;
            $out = (float) $t->amount + (float) $t->fee;

            $byDay[$day][$from] = ($byDay[$day][$from] ?? 0) - $out;
            $byDay[$day][$to] = ($byDay[$day][$to] ?? 0) + (float) $t->amount;
        }

        return $byDay;
    }
}