<?php

namespace App\Http\Controllers;

use App\Http\Requests\DrilldownRequest;
use App\Services\Dashboard\DrilldownService;

/**
 * نزول تفاصيل الداشبورد: أي رقم في مخطط → معاملاته الفعلية.
 *
 * نقطة نهاية JSON خفيفة تستهلكها اللوحة الجانبية (Drawer) — لا إعادة
 * رسم صفحة كاملة، فقط بيانات السياق الذي نقر عليه المستخدم.
 */
class DrilldownController extends Controller
{
    public function __construct(
        protected DrilldownService $drilldown
    ) {
    }

    public function __invoke(DrilldownRequest $request)
    {
        $data = $this->drilldown->transactions(
            user: $request->user(),
            filters: $request->filters(),
            range: $request->validated('range'),
            from: $request->validated('from'),
            to: $request->validated('to')
        );

        /* مشاركة Inertia فقط ليتولى الترميز — الطلب يصل بـ XHR من fetch */
        return response()->json($data);
    }
}
