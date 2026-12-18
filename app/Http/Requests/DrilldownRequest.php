<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

/**
 * طلب نزول تفاصيل الداشبورد.
 *
 * الحقول كلها اختيارية: نقطة مخطط ترسل date أو category أو account
 * (أو تركيبة) + نطاق الفترة الحالي كي تُشتق نفس نافذة الداشبورد.
 */
class DrilldownRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'date' => ['nullable', 'date'],
            'category' => ['nullable'], // id رقمي أو 'none' لغير المصنف
            'account' => ['nullable', 'integer'],
            'type' => ['nullable', Rule::in(['income', 'expense'])],

            /* نفس قواعد RangeQueryRequest — نافذة الفترة */
            'range' => ['nullable', 'string'],
            'from' => ['nullable', 'date'],
            'to' => ['nullable', 'date'],
        ];
    }

    /**
     * القيم التي تحدد سياق الاستعلام (ما عدا نطاق الفترة).
     */
    public function filters(): array
    {
        return [
            'date' => $this->validated('date'),
            'category' => $this->validated('category'),
            'account' => $this->validated('account'),
            'type' => $this->validated('type'),
        ];
    }
}
