<?php

namespace App\Http\Requests\Intelligence;

use App\Http\Requests\Finance\MoneyRules;
use App\Models\RecurringTransaction;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class RecurringRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user()->can('recurring.manage');
    }

    public function rules(): array
    {
        $companyId = current_company()?->id;
        $type = $this->input('type', $this->route('recurring')?->type);

        return [
            'name' => ['required', 'string', 'max:150'],
            'type' => [$this->isMethod('post') ? 'required' : 'sometimes', Rule::in(['income', 'expense'])],
            'financial_account_id' => ['required', 'integer', Rule::exists('financial_accounts', 'id')->where('company_id', $companyId)->where('is_active', true)],
            'category_id' => ['nullable', 'integer', Rule::exists('categories', 'id')->where('company_id', $companyId)->where('type', $type)],
            'customer_id' => ['nullable', 'integer', Rule::exists('customers', 'id')->where('company_id', $companyId)],
            'supplier_id' => ['nullable', 'integer', Rule::exists('suppliers', 'id')->where('company_id', $companyId)],
            'department_id' => ['nullable', 'integer', Rule::exists('departments', 'id')->where('company_id', $companyId)],
            'amount' => MoneyRules::positive(),
            'description' => ['nullable', 'string', 'max:250'],
            'frequency' => ['required', Rule::in(RecurringTransaction::FREQUENCIES)],
            'start_date' => ['required', 'date'],
            'end_date' => ['nullable', 'date', 'after_or_equal:start_date'],
            'max_occurrences' => ['nullable', 'integer', 'between:1,10000'],
        ];
    }
}
