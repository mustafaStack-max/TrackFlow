<?php

namespace App\Http\Requests;

use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class GoalRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    /**
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        $accountIdRules = ['nullable', 'integer', Rule::exists('accounts', 'id')->where('user_id', $this->user()->id)];

        return [
            'name' => ['required', 'string', 'max:60'],
            'target_amount' => ['required', 'numeric', 'min:1', 'max:99999999'],
            'saved_amount' => ['nullable', 'numeric', 'min:0', 'max:99999999'],
            'account_id' => $accountIdRules,
            'deadline' => ['nullable', 'date', 'after_or_equal:today'],
            'color_hex' => ['nullable', 'string', 'regex:/^#[0-9a-fA-F]{6}$/'],
            'notes' => ['nullable', 'string', 'max:500'],
        ];
    }

    public function messages(): array
    {
        return [
            'name.required' => 'اسم الهدف مطلوب.',
            'name.max' => 'اسم الهدف لا يتجاوز 60 حرفًا.',
            'target_amount.required' => 'المبلغ المستهدف مطلوب.',
            'target_amount.min' => 'المبلغ المستهدف يجب أن يكون أكبر من صفر.',
            'deadline.after_or_equal' => 'الموعد النهائي لا يمكن أن يكون في الماضي.',
            'color_hex.regex' => 'اللون يجب أن يكون بصيغة #RRGGBB.',
            'account_id.exists' => 'الحساب المحدد غير موجود.',
        ];
    }
}
