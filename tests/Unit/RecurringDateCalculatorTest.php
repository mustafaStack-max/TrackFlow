<?php

namespace Tests\Unit;

use App\Support\RecurringDateCalculator;
use Carbon\CarbonImmutable;
use Tests\TestCase;

/**
 * ★ اختبارات حاسبة المواعيد (خطة v3 §5 + §14.1).
 *
 * اختبار الحقيقة من الخطة: مرساة 2027-01-31 شهريًا ⇒
 * 31 يناير، 28 فبراير، 31 مارس، 30 أبريل — لا انزياح 31→28→28.
 */
class RecurringDateCalculatorTest extends TestCase
{
    private const FREQ = RecurringDateCalculator::FREQUENCIES;

    /* ================= شهري — اختبار الحقيقة ================= */

    public function test_monthly_truth_test_anchor_january_31(): void
    {
        $anchor = CarbonImmutable::parse('2027-01-31');

        $this->assertSame('2027-01-31', RecurringDateCalculator::firstOccurrenceOnOrAfter($anchor, 'monthly', $anchor)->toDateString());

        $seq = [];
        $current = $anchor;
        foreach (range(1, 5) as $i) {
            $current = RecurringDateCalculator::nextOccurrenceAfter($anchor, 'monthly', $current);
            $seq[] = $current->toDateString();
        }

        // ★ فبراير يقصّ إلى 28 ثم تعود المرساة: مارس 31 وأبريل 30 — لا انزياح
        $this->assertSame([
            '2027-02-28',
            '2027-03-31',
            '2027-04-30',
            '2027-05-31',
            '2027-06-30',
        ], $seq);
    }

    public function test_monthly_normal_day(): void
    {
        $anchor = CarbonImmutable::parse('2027-01-05');

        $onOrAfter = RecurringDateCalculator::firstOccurrenceOnOrAfter($anchor, 'monthly', CarbonImmutable::parse('2027-05-20'));
        $this->assertSame('2027-06-05', $onOrAfter->toDateString());

        // شمولية الحد: التاريخ نفسه موعدًا يُعاد كما هو
        $inclusive = RecurringDateCalculator::firstOccurrenceOnOrAfter($anchor, 'monthly', CarbonImmutable::parse('2027-05-05'));
        $this->assertSame('2027-05-05', $inclusive->toDateString());
    }

    public function test_monthly_before_anchor_returns_anchor(): void
    {
        $anchor = CarbonImmutable::parse('2027-06-15');

        $result = RecurringDateCalculator::firstOccurrenceOnOrAfter($anchor, 'monthly', CarbonImmutable::parse('2026-01-01'));
        $this->assertSame('2027-06-15', $result->toDateString());
    }

    public function test_monthly_leap_february_clamps_then_returns(): void
    {
        $anchor = CarbonImmutable::parse('2024-01-30');

        $feb = RecurringDateCalculator::nextOccurrenceAfter($anchor, 'monthly', $anchor);
        $this->assertSame('2024-02-29', $feb->toDateString()); // كبيسة: 30 → 29

        $mar = RecurringDateCalculator::nextOccurrenceAfter($anchor, 'monthly', $feb);
        $this->assertSame('2024-03-30', $mar->toDateString()); // عاد رقم المرساة
    }

    /* ================= أسبوعي ================= */

    public function test_weekly_same_weekday_grid(): void
    {
        $anchor = CarbonImmutable::parse('2026-12-07'); // اثنين

        $seq = [];
        $current = $anchor;
        foreach (range(1, 3) as $i) {
            $current = RecurringDateCalculator::nextOccurrenceAfter($anchor, 'weekly', $current);
            $seq[] = $current->toDateString();
        }
        $this->assertSame(['2026-12-14', '2026-12-21', '2026-12-28'], $seq);

        // داخل الشبكة: أول موعد على أو بعد الأربعاء 2026-12-09 = 2026-12-14
        $mid = RecurringDateCalculator::firstOccurrenceOnOrAfter($anchor, 'weekly', CarbonImmutable::parse('2026-12-09'));
        $this->assertSame('2026-12-14', $mid->toDateString());

        // قبل المرساة → المرساة نفسها
        $before = RecurringDateCalculator::firstOccurrenceOnOrAfter($anchor, 'weekly', CarbonImmutable::parse('2026-12-01'));
        $this->assertSame('2026-12-07', $before->toDateString());

        // المرساة نفسها شاملة
        $same = RecurringDateCalculator::firstOccurrenceOnOrAfter($anchor, 'weekly', $anchor);
        $this->assertSame('2026-12-07', $same->toDateString());
    }

    /* ================= سنوي ================= */

    public function test_yearly_leap_day_falls_back_to_28(): void
    {
        $anchor = CarbonImmutable::parse('2024-02-29');

        $seq = [];
        $current = $anchor;
        foreach (range(1, 4) as $i) {
            $current = RecurringDateCalculator::nextOccurrenceAfter($anchor, 'yearly', $current);
            $seq[] = $current->toDateString();
        }

        // 2028 كبيسة → يعود 29 فبراير
        $this->assertSame(['2025-02-28', '2026-02-28', '2027-02-28', '2028-02-29'], $seq);
    }

    public function test_yearly_normal(): void
    {
        $anchor = CarbonImmutable::parse('2026-08-15');

        $onOrAfter = RecurringDateCalculator::firstOccurrenceOnOrAfter($anchor, 'yearly', CarbonImmutable::parse('2030-01-01'));
        $this->assertSame('2030-08-15', $onOrAfter->toDateString());

        $next = RecurringDateCalculator::nextOccurrenceAfter($anchor, 'yearly', CarbonImmutable::parse('2026-08-15'));
        $this->assertSame('2027-08-15', $next->toDateString());
    }

    /* ================= دفاعي ================= */

    public function test_invalid_frequency_is_rejected(): void
    {
        $this->expectException(\InvalidArgumentException::class);

        RecurringDateCalculator::firstOccurrenceOnOrAfter(
            CarbonImmutable::parse('2027-01-01'),
            'daily',
            CarbonImmutable::parse('2027-01-01'),
        );
    }

    public function test_all_supported_frequencies_declared(): void
    {
        $this->assertSame(['weekly', 'monthly', 'yearly'], self::FREQ);
    }
}
