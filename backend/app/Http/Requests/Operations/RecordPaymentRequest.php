<?php

namespace App\Http\Requests\Operations;

use App\Http\Requests\Finance\MoneyRules;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class RecordPaymentRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user()->can('payments.record');
    }

    public function rules(): array
    {
        $companyId = current_company()?->id;

        return [
            'amount' => MoneyRules::positive(),
            'financial_account_id' => ['required', 'integer', Rule::exists('financial_accounts', 'id')->where('company_id', $companyId)->where('is_active', true)],
            'payment_date' => ['required', 'date', 'before_or_equal:today'],
            'method' => ['nullable', Rule::in(['cash', 'bank_transfer', 'card', 'cheque', 'mobile_money', 'other'])],
            'reference' => ['nullable', 'string', 'max:100'],
            'notes' => ['nullable', 'string', 'max:250'],
            'category_id' => ['nullable', 'integer', Rule::exists('categories', 'id')->where('company_id', $companyId)->where('type', 'income')],
        ];
    }
}
