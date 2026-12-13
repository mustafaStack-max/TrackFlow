<?php

namespace App\Http\Requests;

use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class UpdateTransferRequest extends FormRequest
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
            'from_account_id' => [
                'required', 'integer',
                Rule::exists('accounts', 'id')->where('user_id', $this->user()->id),
            ],
            'to_account_id' => [
                'required', 'integer',
                'different:from_account_id',
                Rule::exists('accounts', 'id')->where('user_id', $this->user()->id),
            ],
            'amount'         => ['required', 'numeric', 'gt:0'],
            'fee'            => ['nullable', 'numeric', 'gte:0'],
            'currency'       => ['nullable', 'string', 'size:3'],
            'description'    => ['nullable', 'string', 'max:255'],
            'transfer_date'  => ['required', 'date'],
        ];
    }

    public function messages(): array
    {
        return [
            'to_account_id.different' => 'لا يمكن التحويل إلى نفس الحساب المصدر.',
            'amount.gt'               => 'مبلغ التحويل يجب أن يكون أكبر من صفر.',
        ];
    }
}
