<?php

namespace App\Http\Requests\Finance;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class StoreTransactionRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user()->can('transactions.create');
    }

    public function rules(): array
    {
        $companyId = current_company()?->id;

        return [
            'type' => ['required', Rule::in(['income', 'expense'])],
            'financial_account_id' => ['required', 'integer', Rule::exists('financial_accounts', 'id')->where('company_id', $companyId)->where('is_active', true)],
            'category_id' => ['nullable', 'integer', Rule::exists('categories', 'id')->where('company_id', $companyId)->where('type', $this->input('type'))],
            'department_id' => ['nullable', 'integer', Rule::exists('departments', 'id')->where('company_id', $companyId)],
            'customer_id' => ['nullable', 'integer', Rule::exists('customers', 'id')->where('company_id', $companyId)],
            'supplier_id' => ['nullable', 'integer', Rule::exists('suppliers', 'id')->where('company_id', $companyId)],
            'amount' => MoneyRules::positive(),
            'tax_amount' => ['nullable', 'numeric', 'decimal:0,2', 'gte:0', 'lte:amount'],
            'date' => ['required', 'date', 'before_or_equal:'.now()->addDays(1)->toDateString()],
            'description' => ['nullable', 'string', 'max:250'],
            'payment_method' => ['nullable', Rule::in(['cash', 'bank_transfer', 'card', 'cheque', 'mobile_money', 'other'])],
            'attachments' => ['nullable', 'array', 'max:5'],
            'attachments.*' => ['file', 'max:'.config('flowcash.uploads.max_kb'), 'mimes:'.implode(',', config('flowcash.uploads.mimes'))],
        ];
    }
}
