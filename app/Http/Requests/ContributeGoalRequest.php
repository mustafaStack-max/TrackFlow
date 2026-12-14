<?php

namespace App\Http\Requests;

use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Foundation\Http\FormRequest;

class ContributeGoalRequest extends FormRequest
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
        return [
            'amount' => ['required', 'numeric', 'min:0.01', 'max:99999999'],
        ];
    }

    public function messages(): array
    {
        return [
            'amount.required' => 'مبلغ الإيداع مطلوب.',
            'amount.min' => 'مبلغ الإيداع يجب أن يكون أكبر من صفر.',
        ];
    }
}
