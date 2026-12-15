<?php

namespace App\Http\Requests\Finance;

use App\Models\FinancialAccount;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class StoreAccountRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user()->can('accounts.manage');
    }

    public function rules(): array
    {
        return [
            'name' => ['required', 'string', 'max:120', Rule::unique('financial_accounts')->where('company_id', current_company()?->id)],
            'type' => ['required', Rule::in(FinancialAccount::TYPES)],
            'currency' => ['required', 'string', 'size:3', Rule::in(config('flowcash.currencies'))],
            'bank_name' => ['nullable', 'string', 'max:120'],
            'account_number' => ['nullable', 'string', 'max:64'],
            'color' => ['nullable', 'string', 'regex:/^#[0-9A-Fa-f]{6}$/'],
            'opening_balance' => MoneyRules::any(false),
            'opening_date' => ['required', 'date', 'before_or_equal:today'],
            'description' => ['nullable', 'string', 'max:255'],
        ];
    }
}
