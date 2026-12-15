<?php

namespace App\Support;

use Carbon\CarbonImmutable;
use InvalidArgumentException;

/**
 * ★ حاسبة مواعيد الالتزامات المتكررة (خطة v3 §5).
 *
 * الدوريات المدعومة (D2): weekly / monthly / yearly.
 *
 * قواعد الحساب الموثقة:
 * - أسبوعي: كل 7 أيام من المرساة، نفس يوم الأسبوع.
 * - شهري: نفس رقم يوم المرساة؛ إن لم يوجد (فبراير/30) فآخر يوم
 *   من الشهر، ثم العودة لرقم المرساة في الشهر التالي — الاشتقاق
 *   دائمًا من المرساة لا من تاريخ مقصّر (منع انزياح 31→28→28).
 * - سنوي: نفس الشهر/اليوم؛ 29 فبراير في سنة غير كبيسة → 28 فبراير.
 *
 * اختبار الحقيقة (من الخطة): مرساة 2027-01-31 شهريًا ⇒ 31 يناير،
 * 28 فبراير، 31 مارس، 30 أبريل — لا يتحول مارس وما بعده إلى 28.
 *
 * العمل على تواريخ فقط (startOfDay بتوقيت التطبيق UTC — D7):
 * لا ساعات ولا توقيت صيفي. تنفيذ يدوي لإزاحة الأشهر/السنوات بقصّ
 * اليوم لآخر الشهر عند اللزوم — لا اعتماد على فروق دلالات overflow
 * بين إصدارات Carbon.
 */
class RecurringDateCalculator
{
    public const FREQUENCIES = ['weekly', 'monthly', 'yearly'];

    /**
     * أول موعد استحقاق في الجدولة «على أو بعد» $date.
     * شاملة الحد: إن كان $date نفسه موعدًا تُعاد كما هي.
     */
    public static function firstOccurrenceOnOrAfter(
        CarbonImmutable $anchor,
        string $frequency,
        CarbonImmutable $date
    ): CarbonImmutable {
        $anchor = $anchor->startOfDay();
        $date = $date->startOfDay();
        self::assertFrequency($frequency);

        return match ($frequency) {
            'weekly' => self::weeklyOnOrAfter($anchor, $date),
            'monthly' => self::monthlyOnOrAfter($anchor, $date),
            'yearly' => self::yearlyOnOrAfter($anchor, $date),
        };
    }

    /**
     * الموعد التالي بعد $currentDueDate — دائمًا مشتق من المرساة
     * الأصلية، لا من التاريخ الحالي (منع الانزياح التراكمي).
     */
    public static function nextOccurrenceAfter(
        CarbonImmutable $anchor,
        string $frequency,
        CarbonImmutable $currentDueDate
    ): CarbonImmutable {
        $anchor = $anchor->startOfDay();
        $currentDueDate = $currentDueDate->startOfDay();
        self::assertFrequency($frequency);

        return match ($frequency) {
            'weekly' => self::weeklyOnOrAfter($anchor, $currentDueDate->addDay()),
            'monthly' => self::monthlyOnOrAfter($anchor, $currentDueDate->addDay()),
            'yearly' => self::yearlyOnOrAfter($anchor, $currentDueDate->addDay()),
        };
    }

    /* ==================================================================
     * أسبوعي
     * ================================================================== */

    private static function weeklyOnOrAfter(CarbonImmutable $anchor, CarbonImmutable $date): CarbonImmutable
    {
        if ($date->lte($anchor)) {
            return $anchor;
        }

        $diffDays = (int) $anchor->diffInDays($date);

        // شبكة 7 أيام: موعد ≥ date ⇒ ارجع لأقرب مضاعف 7 يومًا لا يقل عنه
        $steps = (int) ceil($diffDays / 7);

        return $anchor->addDays($steps * 7);
    }

    /* ==================================================================
     * شهري — إزاحة يدوية بقصّ اليوم (لا addMonthsNoOverflow:
     * سلوك محدد بغض النظر عن إصدار Carbon)
     * ================================================================== */

    private static function monthlyOnOrAfter(CarbonImmutable $anchor, CarbonImmutable $date): CarbonImmutable
    {
        $monthsFromAnchor = max(
            0,
            ($date->year - $anchor->year) * 12 + ($date->month - $anchor->month)
        );

        $candidate = self::monthShift($anchor, $monthsFromAnchor);

        // المرجع داخل شهر لاحق لكن اليوم المقصوص سابق للتاريخ → شهر إضافي
        return $candidate->lt($date)
            ? self::monthShift($anchor, $monthsFromAnchor + 1)
            : $candidate;
    }

    /** إزاحة المرساة k شهرًا مع قصّ اليوم لآخر الشهر عند اللزوم. */
    private static function monthShift(CarbonImmutable $anchor, int $k): CarbonImmutable
    {
        $absolute = $anchor->year * 12 + ($anchor->month - 1) + $k;
        $year = intdiv($absolute, 12);
        $month = $absolute % 12 + 1;

        $day = min($anchor->day, self::daysInMonth($year, $month));

        return CarbonImmutable::create($year, $month, $day);
    }

    /* ==================================================================
     * سنوي — نفس المنطق؛ 29 فبراير الكبيسة → 28 في غير الكبيسة
     * ================================================================== */

    private static function yearlyOnOrAfter(CarbonImmutable $anchor, CarbonImmutable $date): CarbonImmutable
    {
        $yearsFromAnchor = max(0, $date->year - $anchor->year);

        $candidate = self::yearShift($anchor, $yearsFromAnchor);

        return $candidate->lt($date)
            ? self::yearShift($anchor, $yearsFromAnchor + 1)
            : $candidate;
    }

    private static function yearShift(CarbonImmutable $anchor, int $k): CarbonImmutable
    {
        $year = $anchor->year + $k;
        $day = min($anchor->day, self::daysInMonth($year, $anchor->month));

        return CarbonImmutable::create($year, $anchor->month, $day);
    }

    /* ==================================================================
     * مساعدات
     * ================================================================== */

    private static function daysInMonth(int $year, int $month): int
    {
        return CarbonImmutable::create($year, $month, 1)->daysInMonth;
    }

    private static function assertFrequency(string $frequency): void
    {
        if (! in_array($frequency, self::FREQUENCIES, true)) {
            throw new InvalidArgumentException("دورية غير مدعومة: {$frequency}");
        }
    }
}
