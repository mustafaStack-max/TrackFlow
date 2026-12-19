<?php

namespace App\Http\Requests;

use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class StoreAccountRequest extends FormRequest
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
        /* ★ unique محصور بالمستخدم: مستخدمان يجوز لهما حساب "نقدية" لكل منهما —
           القاعدة القديمة كانت عالمية فتحجب الاسم على الجميع */
        return [
            "name" => ['string' , 'required' , 'max:100' , Rule::unique('accounts', 'name')->where('user_id', $this->user()->id)] ,
            "uuid" => ['string' ] ,
            "type" => ['string' , 'required'  , Rule::in(['cash','bank','card','savings','other'])] ,
            'balance'=> ['numeric' , 'required'] ,
            'currency' =>  [ 'nullable' , 'string' , 'size:3'] ,
            'color_hex' => ['nullable' , 'string' , 'hex_color'] ,
            'is_active' => [ 'nullable' , 'boolean' ]
        ];
    }
}
