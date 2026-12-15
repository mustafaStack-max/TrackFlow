<?php

namespace App\Console\Commands;

use App\Services\RecurringOccurrenceService;
use Carbon\CarbonImmutable;
use Illuminate\Console\Command;

/**
 * ★ توليد استحقاقات الالتزامات المتكررة (خطة v3 §8).
 *
 * التشغيل:
 * - محليًا:  php artisan schedule:work   (يطلقها يوميًا 06:00 UTC = 07:00 المغرب — D7)
 *   أو يدويًا: php artisan recurring:generate
 * - إنتاج:   cron كل دقيقة → php artisan schedule:run
 *
 * --date=YYYY-MM-DD للمحاكاة والاختبار فقط (وقت مجمّد) — لا عامل طابور
 * في v1 (الإشعارات متزامنة — تدقيق الخطة §2/13).
 */
class GenerateRecurringTransactions extends Command
{
    protected $signature = 'recurring:generate
        {--date= : تاريخ مرجعي للمحاكاة بصيغة Y-m-d (اختباري فقط)}';

    protected $description = 'توليد استحقاقات الالتزامات المتكررة المستحقة (معاملات تلقائية أو سجلات بانتظار قرارك)';

    public function handle(RecurringOccurrenceService $service): int
    {
        $dateOption = $this->option('date');

        if ($dateOption !== null && ! preg_match('/^\d{4}-\d{2}-\d{2}$/', $dateOption)) {
            $this->error('صيغة --date غير صحيحة — استعمل Y-m-d مثل 2027-01-01.');

            return self::FAILURE;
        }

        $today = $dateOption !== null
            ? CarbonImmutable::parse($dateOption)->startOfDay()
            : CarbonImmutable::today();

        $this->info("مرجع اليوم: {$today->toDateString()} (توقيت التطبيق UTC — D7)");

        $report = $service->generateDue($today);

        $this->newLine();
        $this->table(['البند', 'العدد'], [
            ['قواعد مستحقة (checked)', $report['checked']],
            ['معاملات مولدة (generated)', $report['generated']],
            ['بانتظار قرارك — اسألني (pending)', $report['pending']],
            ['تحتاج مراجعتك — فائت قديم (needs_review)', $report['needs_review']],
            ['سجلات موجودة سلفًا (skipped)', $report['skipped']],
            ['فشل توليد (failed)', $report['failed']],
            ['قواعد مُعلّقة (suspended)', $report['suspended']],
        ]);

        if (! empty($report['errors'])) {
            $this->warn('أخطاء قواعد فردية (لم توقف الدفعة):');
            foreach ($report['errors'] as $error) {
                $this->warn('  - '.$error);
            }

            return self::FAILURE;
        }

        return self::SUCCESS;
    }
}
