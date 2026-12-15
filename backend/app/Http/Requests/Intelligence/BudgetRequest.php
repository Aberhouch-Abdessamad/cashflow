<?php

namespace App\Http\Requests\Intelligence;

use App\Http\Requests\Finance\MoneyRules;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class BudgetRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user()->can('budgets.manage');
    }

    public function rules(): array
    {
        $companyId = current_company()?->id;

        return [
            'name' => ['required', 'string', 'max:150'],
            'period_type' => ['required', Rule::in(['monthly', 'yearly'])],
            // monthly: "2026-03", yearly: "2026"
            'period' => ['required', 'string', $this->input('period_type') === 'yearly' ? 'regex:/^\d{4}$/' : 'regex:/^\d{4}-(0[1-9]|1[0-2])$/'],
            'department_id' => ['nullable', 'integer', Rule::exists('departments', 'id')->where('company_id', $companyId)],
            'category_id' => ['nullable', 'integer', Rule::exists('categories', 'id')->where('company_id', $companyId)->where('type', 'expense')],
            'amount' => MoneyRules::positive(),
            'alert_threshold' => ['nullable', 'integer', 'between:1,100'],
            'hard_limit' => ['boolean'],
            'notes' => ['nullable', 'string', 'max:1000'],
            'is_active' => ['boolean'],
            'repeat_months' => ['nullable', 'integer', 'between:1,12'], // create the same monthly budget for N months
        ];
    }
}
