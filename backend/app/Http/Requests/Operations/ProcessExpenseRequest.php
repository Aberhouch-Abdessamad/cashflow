<?php

namespace App\Http\Requests\Operations;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class ProcessExpenseRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user()->can('expenses.process');
    }

    public function rules(): array
    {
        return [
            'financial_account_id' => ['required', 'integer', Rule::exists('financial_accounts', 'id')->where('company_id', current_company()?->id)->where('is_active', true)],
            'payment_date' => ['required', 'date', 'before_or_equal:today'],
            'method' => ['nullable', Rule::in(['cash', 'bank_transfer', 'card', 'cheque', 'mobile_money', 'other'])],
        ];
    }
}
