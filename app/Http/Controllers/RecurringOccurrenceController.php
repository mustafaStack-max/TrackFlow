<?php

namespace App\Http\Controllers;

use App\Models\RecurringOccurrence;
use App\Services\RecurringOccurrenceService;
use Illuminate\Http\Request;
use Throwable;

/**
 * ★ الموافقة/التجاوز على استحقاقات الالتزامات (§7.2) —
 * الملكية عبر Policy (occurrence->rule->user_id)، لا تُفترض من
 * إخفاء الأزرار في React.
 */
class RecurringOccurrenceController extends Controller
{
    public function __construct(protected RecurringOccurrenceService $service)
    {
        //
    }

    public function approve(Request $request, RecurringOccurrence $occurrence)
    {
        $this->authorize('approve', $occurrence);

        try {
            $result = $this->service->approve($occurrence);
        } catch (Throwable $e) {
            return back()->with([
                'success' => false,
                'message' => $e->getMessage(),
            ]);
        }

        return back()->with(['success' => true, 'message' => $result['message']]);
    }

    public function skip(Request $request, RecurringOccurrence $occurrence)
    {
        $this->authorize('skip', $occurrence);

        try {
            $result = $this->service->skip($occurrence);
        } catch (Throwable $e) {
            return back()->with([
                'success' => false,
                'message' => $e->getMessage(),
            ]);
        }

        return back()->with(['success' => true, 'message' => $result['message']]);
    }
}
