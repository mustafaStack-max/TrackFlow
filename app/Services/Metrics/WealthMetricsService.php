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
        /* ★ نهاية النافذة المطلوبة من المستخدم — تُحفظ منفصلة عن نهاية
           الرسم الممتدة أدناه: المرساة والنمو يُقاسان على نافذة المستخدم
           نفسها لا على أيام التمديد المستقبلية. */
        $reqEnd = $until->copy()->endOfDay();
        $end = $reqEnd;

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

        /* ★ BUG-A (أصل تقرير المستخدم): أول نقطة تُبث بعد دمج حركات أول يوم
           في الفترة (راتب أول الشهر لا يختفي) — الرصيد الابتتائي الزمني يبقى
           داخل $running لاشتقاق الخط، والمرساة تُحسب أسفل من الرصيد الحي. */
        $points = [];

        $firstDayKey = $start->format('Y-m-d');
        $dayNets = $byDay[$firstDayKey] ?? [];
        if ($dayNets) {
            foreach ($dayNets as $accId => $net) {
                if (isset($running[$accId])) {
                    $running[$accId] += $net;
                }
            }
        }

        $points[] = $makePoint($firstDayKey);

        $movedAfterFirstDay = false;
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
                $movedAfterFirstDay = true;
            }

            $cursor->addDay();
        }

        /* نقطة نهاية النافذة تُبث فقط عند خط مستقر (لا حركات بعد اليوم الأول):
           ترسم الخط المسطح عبر كامل النافذة بدل نقطة يتيمة، ولا تكرر نقطة
           زائدة بعد آخر يوم حركة — التكرار كان يضخّم سلسلة النقاط ويربك
           عدّها وعرض المبيان (شاهد: نقطة ثالثة بعد آخر حركة). */
        if (! $movedAfterFirstDay && $end->format('Y-m-d') !== $firstDayKey) {
            $points[] = $makePoint($end->format('Y-m-d'));
        }

       
        $lines = $accounts->map(fn ($a) => [
            'key' => 'acc_' . $a->id,
            'name' => $a->name,
            'color' => $a->color_hex,
        ])->values()->toArray();

        $lines[] = ['key' => 'total', 'name' => 'الثروة الإجمالية', 'color' => '#ffc107'];


        $currentWealth = (float) $user->accounts()->sum('balance');

        /* ★ المرساة الحية (BUG-C + تقرير «خط −292.86 بينما الرصيد الحقيقي +89.14»):
           المرساة الزمنية (ثروة ما قبل حركات الفترة) تشوّهها الحركات المؤرخة
           مستقبلًا — أثرها مُطبّق على balance فور الإنشاء فيصير «ما قبل الفترة»
           أعلى من رصيدك الحقيقي بمقدارها، فيُعرض نمو سالب زائف (−81% مثلاً)
           رغم أن الفترة نفسها لم تشهد أي حركة.
           المرساة الصحيحة: الرصيد الحي − صافي حركات النافذة المطلوبة نفسها
           (معاملات + تحويلات، الحسابات النشطة فقط، ودون أيام التمديد
           المستقبلية) → النمو = أثر حركات الفترة الفعلي على ثروتك. */
        $reqEndKey = $reqEnd->format('Y-m-d');
        $inWindowNet = 0.0;
        foreach ($byDay as $dayKey => $perAccount) {
            if ($dayKey > $reqEndKey) {
                continue; // أيام التمديد المستقبلية خارج نافذة المستخدم
            }

            foreach ($perAccount as $accId => $net) {
                if (isset($running[$accId])) {
                    $inWindowNet += $net;
                }
            }
        }

        return [
            'lines' => $lines,
            'points' => $points,
            'current' => round($currentWealth, 2),
            'start' => round($currentWealth - $inWindowNet, 2),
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