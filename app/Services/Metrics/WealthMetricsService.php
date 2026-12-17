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
        $reqEnd = $until->copy()->endOfDay();

        /* ★ البناء العكسي (الإصلاح الجذري لكل تقارير «خط نقد سالب» المتكررة):
           النقطة الأخيرة = مجموع أرصدة الحسابات النشطة الحية، مهما انزياح تاريخ
           أو طُبِّق رصيد خارج سجل المعاملات (استيراد، تعديل يدوي، حركة مؤرخة
           مستقبلًا أثرها مُطبّق فورًا...). البناء الأمامي السابق اشتقّ رصيدًا
           ابتدائيًا من «رصيد − تاريخ الحركات» فكان أي انزياح يفسد الخط كله
           ويولّد قيمًا مستحيلة (تقرير: خط −292.86 بينما الرصيد الحقيقي +89.14).

           الخطة: نجمع أثر الحركات (معاملات + تحويلات) يوميًا لكل حساب، ثم نمشي
           من الرصيد الحي إلى الخلف ناقصين أثر الأيام اللاحقة؛ نقطتنا الأخيرة
           تطابق الرصيد الحي بالضرورة — لا قيم سالبة زائفة بعد الآن. */
        $dayExpr = $this->metrics->dayExpression();

        $end = $reqEnd;

        /* ★ نافذة الرسم تشمل أيام حركات مؤرخة بعد نهاية نافذة المستخدم
           (أثرها على الرصيد مطبّق فورًا): نرسمها كي يُغلق الخط على الرصيد
           الحي، لكن المرساة تبقى على نافذة المستخدم نفسها (انظر أسفل). */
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

        $byDay = [];

        /* ★ معاملات داخل [start, end] مجمعة يوميًا لكل حساب */
        $rows = $user->transactions()
            ->whereBetween('transaction_date', [$start, $end])
            ->selectRaw("
                {$dayExpr} as day,
                account_id,
                COALESCE(SUM(CASE WHEN type = 'income' THEN amount ELSE -amount END), 0) as net
            ")
            ->groupBy(DB::raw($dayExpr), 'account_id')
            ->get();

        foreach ($rows as $r) {
            $byDay[$r->day][(int) $r->account_id] = (float) $r->net;
        }

        /* ★ تحويلات داخل الفترة مجمعة يوميًا — تُدمج مع byDay مثل المعاملات.
           التحويلات تحرّك الأرصدة دون سجل معاملات؛ إغفالها كان يفسد الاشتقاق
           لكل الحسابات. أثرها: المصدر −(amount+fee)، المستقبِل +amount. */
        $transferByDay = $this->transferNetByDay($user, $start, $end);
        foreach ($transferByDay as $day => $perAccount) {
            foreach ($perAccount as $accId => $net) {
                $byDay[$day][$accId] = ($byDay[$day][$accId] ?? 0) + $net;
            }
        }

        ksort($byDay);

        /* ★ البناء العكسي — القلب الجديد:
           نجهّز «رصيد بداية كل يوم» بمسح الأيام من الأخير إلى الأول بحيث
           يبدأ اليوم الأخير من الرصيد الحي (running) ثم نطرح أثر اليوم نفسه
           للحصول على قيمة اليوم قبل حركاته. النتيجة: قيمة أي يوم = رصيدك
           الحقيقي ناقص أثر كل ما حدث بعده — التناقض مع balance مستحيل. */
        $running = [];
        foreach ($accounts as $a) {
            $running[$a->id] = (float) $a->balance;
        }

        $dayOpening = []; // [Y-m-d][account_id] => رصيد لحظة افتتاح اليوم (قبل حركاته)

        $dayKeys = array_keys($byDay);
        for ($i = count($dayKeys) - 1; $i >= 0; $i--) {
            $dayKey = $dayKeys[$i];

            /* نطرح أثر اليوم أولًا: ما يتبقى = الرصيد قبل حركاته = إغلاق اليوم
               السابق (لآخر يوم: الرصيد الحي − أثره). الترتيب معكوس هنا بالضبط. */
            foreach ($byDay[$dayKey] as $accId => $net) {
                if (isset($running[$accId])) {
                    $running[$accId] -= $net;
                }
            }

            $dayOpening[$dayKey] = $running;
        }

        $makePointFrom = function (array $balances, string $date) use ($accounts) {
            $point = ['date' => $date];
            $total = 0.0;
            foreach ($accounts as $a) {
                $v = round($balances[$a->id] ?? 0.0, 2);
                $point['acc_' . $a->id] = $v;
                $total += $v;
            }
            $point['total'] = round($total, 2);
            return $point;
        };

        /* إصدار النقاط: لكل يوم ذي حركات نُصدر نقطة بقيمة «الرصيد بعد حركات
           اليوم» (opening + net) — هذه قيمة نهاية اليوم الصادقة تاريخيًا.
           أول يوم في نافذة المستخدم يُصدر أيضًا نقطة افتتاحه (start anchor)
           إن كان له حركات، ليرى المستخدم خط البداية. */
        $points = [];
        $firstDayKey = $start->format('Y-m-d');

        foreach ($byDay as $dayKey => $perAccount) {
            $after = $dayOpening[$dayKey];
            foreach ($perAccount as $accId => $net) {
                if (isset($after[$accId])) {
                    $after[$accId] += $net;
                }
            }

            $points[] = $makePointFrom($after, $dayKey);
        }

        /* ★ خط مستقر (لا حركات إطلاقًا في النافذة): نقطتان — أول وآخر يوم —
           حتى لا يُرسم الخط كنقطة يتيمة، وكلاهما من الرصيد الحي مباشرة. */
        if (count($points) === 0 && $end->format('Y-m-d') !== $firstDayKey) {
            $flat = [];
            foreach ($accounts as $a) {
                $flat[$a->id] = (float) $a->balance;
            }
            $points[] = $makePointFrom($flat, $firstDayKey);
            $points[] = $makePointFrom($flat, $end->format('Y-m-d'));
        } elseif (count($points) === 0) {
            $flat = [];
            foreach ($accounts as $a) {
                $flat[$a->id] = (float) $a->balance;
            }
            $points[] = $makePointFrom($flat, $firstDayKey);
        }

        $lines = $accounts->map(fn ($a) => [
            'key' => 'acc_' . $a->id,
            'name' => $a->name,
            'color' => $a->color_hex,
        ])->values()->toArray();

        $lines[] = ['key' => 'total', 'name' => 'الثروة الإجمالية', 'color' => '#ffc107'];

        $currentWealth = 0.0;
        foreach ($accounts as $a) {
            $currentWealth += (float) $a->balance;
        }

        /* ★ المرساة (نمو الفترة) = ثروة بداية نافذة المستخدم نفسها:
           - أول يوم ذي حركات داخل نافذة المستخدم → رصيد افتتاحه من البناء
             العكسي: ثروة ما قبل أول حركة في الفترة — صادقة تاريخيًا ولا
             تتأثر بالحركات المؤرخة بعد النافذة (أثرها على الرصيد الحي
             مطبّق لكنها خارج النمو — عقد إصلاح تقرير «−81% زائف»).
           - لا حركات داخل النافذة → المرساة = الرصيد الحي: نمو الفترة = 0.
           الصيغة القديمة (الرصيد الحي − صافي النافذة) كانت تتسرب إليها
           آثار الحركات اللاحقة فيولد مرساة سالبة زائفة (−500 والثروة
           الحقيقية عند البداية كانت 0). */
        $reqEndKey = $reqEnd->format('Y-m-d');
        $anchorTotal = $currentWealth;
        foreach ($byDay as $dayKey => $unused) {
            if ($dayKey > $reqEndKey) {
                break; // byDay مرتبة زمنيًا — أول مفتاح = أقدم يوم
            }

            $anchorTotal = array_sum($dayOpening[$dayKey]);
            break; // أول يوم ذي حركات داخل النافذة فقط
        }

        return [
            'lines' => $lines,
            'points' => $points,
            'current' => round($currentWealth, 2),
            'start' => round($anchorTotal, 2),
        ];
    }

    /* ═══════════════ ★ التحويلات — مساعدات صافي الأثر ═══════════════
       التحويلات تحرّك الأرصدة دون سجل معاملات؛ هذه الدوال تعوّضها هنا
       حتى تبقى خطوط الثروة صحيحة لكل حساب. الجمع في PHP (بيانات صغيرة). */

    /**
     * صافي أثر التحويلات لكل حساب داخل نافذة، مجمعًا يوميًا:
     * [Y-m-d][account_id] => net. المصدر −(amount+fee)، المستقبِل +amount.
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
