<?php

namespace App\Http\Requests\Accounting;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

/** Shape validation for manual journal entries. Balancing and period rules live in JournalService. */
class JournalEntryRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user()->can('accounting.manage');
    }

    public function rules(): array
    {
        $company = current_company()?->id;
        $amount = ['nullable', 'regex:/^\d{1,13}(\.\d{1,2})?$/'];

        return [
            'date' => ['required', 'date'],
            'memo' => ['nullable', 'string', 'max:250'],
            'reference' => ['nullable', 'string', 'max:64'],
            'post' => ['sometimes', 'boolean'],
            'lines' => ['required', 'array', 'min:2', 'max:200'],
            'lines.*.ledger_account_id' => ['required', 'integer', Rule::exists('ledger_accounts', 'id')->where('company_id', $company)],
            'lines.*.debit' => $amount,
            'lines.*.credit' => $amount,
            'lines.*.description' => ['nullable', 'string', 'max:250'],
            'lines.*.department_id' => ['nullable', 'integer', Rule::exists('departments', 'id')->where('company_id', $company)],
        ];
    }

    public function messages(): array
    {
        return [
            'lines.min' => 'A journal entry needs at least two lines.',
            'lines.*.debit.regex' => 'Use a positive amount with up to 2 decimals.',
            'lines.*.credit.regex' => 'Use a positive amount with up to 2 decimals.',
            'lines.*.ledger_account_id.exists' => 'Choose an account from your chart of accounts.',
        ];
    }
}
