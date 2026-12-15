<?php

namespace App\Http\Requests;

use App\Models\Category;
use App\Models\RecurringRule;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

/**
 * ★ طلب قاعدة الالتزام المتكرر — نمط GoalRequest (§7.1):
 * قواعد الحقول + رسائل عربية، والملكية/النشاط/الفئة في
 * withValidator لتجربة استعمال واضحة. نفس الفحوص تُعاد في
 * RecurringRuleService::assertAccountAndCategoryAreUsable —
 * لحماية مسار الوكيل والأمر المجدول (لا نثق بالواجهة وحدها).
 *
 * ملاحظات سياسة:
 * - start_date ماضٍ مسموح (§6.1) — الفائت يذهب لمسار D6.
 * - end_date شامل (يوم الاستحقاق الأخير يُعالج): يكفي أن يوافق
 *   start_date (التزام لمرة واحدة) أو يأتي بعده.
 * - العملة لا تُقبل من العميل إطلاقًا — تُشتق من الحساب في الخدمة.
 */
class RecurringRuleRequest extends FormRequest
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
            'name' => ['required', 'string', 'max:60'],
            'type' => ['required', Rule::in([RecurringRule::TYPE_EXPENSE, RecurringRule::TYPE_INCOME])],
            'amount' => ['required', 'numeric', 'min:0.01', 'max:99999999'],
            'account_id' => ['required', 'integer'],
            'category_id' => ['required', 'integer'],
            'frequency' => ['required', Rule::in([
                RecurringRule::FREQUENCY_WEEKLY,
                RecurringRule::FREQUENCY_MONTHLY,
                RecurringRule::FREQUENCY_YEARLY,
            ])],
            'start_date' => ['required', 'date'],
            'end_date' => ['nullable', 'date', 'after_or_equal:start_date'],
            'auto_generate' => ['nullable', 'boolean'],
            'notes' => ['nullable', 'string', 'max:500'],
        ];
    }

    public function messages(): array
    {
        return [
            'name.required' => 'اسم الالتزام مطلوب.',
            'name.max' => 'اسم الالتزام لا يتجاوز 60 حرفًا.',
            'type.required' => 'نوع الالتزام مطلوب.',
            'type.in' => 'نوع الالتزام غير صحيح.',
            'amount.required' => 'المبلغ مطلوب.',
            'amount.min' => 'المبلغ يجب أن يكون أكبر من صفر.',
            'amount.max' => 'المبلغ كبير جدًا.',
            'account_id.required' => 'الحساب مطلوب.',
            'account_id.integer' => 'الحساب غير صحيح.',
            'category_id.required' => 'الفئة مطلوبة.',
            'category_id.integer' => 'الفئة غير صحيحة.',
            'frequency.required' => 'دورية الالتزام مطلوبة.',
            'frequency.in' => 'الدورية يجب أن تكون أسبوعية أو شهرية أو سنوية.',
            'start_date.required' => 'تاريخ أول استحقاق مطلوب.',
            'start_date.date' => 'تاريخ أول استحقاق غير صحيح.',
            'end_date.date' => 'تاريخ الانتهاء غير صحيح.',
            'end_date.after_or_equal' => 'تاريخ الانتهاء يجب أن يوافق تاريخ البداية أو يأتي بعدها.',
            'auto_generate.boolean' => 'طريقة التسجيل غير صحيحة.',
            'notes.max' => 'الملاحظات لا تتجاوز 500 حرف.',
        ];
    }

    /** فحوص الملكية والنشاط والفئة برسائل عربية واضحة (فور فشل القواعد). */
    public function withValidator($validator): void
    {
        $validator->after(function ($v) {
            $user = $this->user();

            $accountId = (int) $this->input('account_id');
            if ($accountId > 0) {
                $account = $user->accounts()->find($accountId);

                if (! $account) {
                    $v->errors()->add('account_id', 'الحساب المحدد غير موجود أو لا يخصك.');
                } elseif (! $account->is_active) {
                    $v->errors()->add('account_id', 'الحساب المحدد موقوف — اختر حسابًا نشطًا.');
                }
            }

            $categoryId = (int) $this->input('category_id');
            if ($categoryId > 0) {
                $categoryExists = Category::query()
                    ->where(function ($q) use ($user) {
                        $q->where('user_id', $user->id)->orWhere('is_system', true);
                    })
                    ->whereKey($categoryId)
                    ->exists();

                if (! $categoryExists) {
                    $v->errors()->add('category_id', 'الفئة المحددة غير موجودة أو محذوفة.');
                }
            }
        });
    }
}
