<?php

namespace App\Http\Requests;

use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class UpdateTransactionRequest extends FormRequest
{
    /**
     * Determine if the user is authorized to make this request.
     */
    public function authorize(): bool
    {
        return true;
    }

    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            /* ★ exists محصور بالمستخدم — نفس عقد Store: ملكية الصف شرط الوجود.
               الفئات النظامية (is_system، user_id فارغ) مشتركة ومسموحة —
               نفس عقد StoreBudgetRequest وقائمة forUserWithUsage المعروضة. */
            'category_id' => ['required', Rule::exists('categories', 'id')->where(function ($query) {
                $query->where('user_id', $this->user()->id)
                    ->orWhere('is_system', true);
            })],
            'account_id' => ['required', Rule::exists('accounts', 'id')->where('user_id', $this->user()->id)],
            'type' => 'required|in:expense,income',
            'description' => 'nullable|string|max:255',
            'amount' => 'required|numeric',
            'currency' => 'nullable|string|size:3',
            'transaction_date' => 'nullable|date',
            'payment_method' => 'required|in:cash,card,transfer,other',
        ];
    }
}
