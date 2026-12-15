<?php

namespace App\Http\Requests\Accounting;

use App\Models\LedgerAccount;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class LedgerAccountRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user()->can('accounting.setup');
    }

    public function rules(): array
    {
        $company = current_company()?->id;
        /** @var LedgerAccount|null $account */
        $account = $this->route('ledgerAccount');
        $creating = $account === null;

        return [
            'code' => ['required', 'string', 'max:20', 'regex:/^[0-9A-Za-z.\-]+$/',
                Rule::unique('ledger_accounts', 'code')->where('company_id', $company)->ignore($account?->id)],
            'name' => ['required', 'string', 'max:120'],
            // The type of an existing account never changes: it would rewrite the meaning of posted history.
            'type' => $creating ? ['required', Rule::in(LedgerAccount::TYPES)] : ['prohibited'],
            'parent_id' => ['nullable', 'integer', Rule::exists('ledger_accounts', 'id')->where('company_id', $company), Rule::notIn([$account?->id])],
            'is_active' => ['sometimes', 'boolean'],
            'description' => ['nullable', 'string', 'max:255'],
        ];
    }

    public function messages(): array
    {
        return ['type.prohibited' => 'An account’s type cannot be changed once created. Create a new account instead.'];
    }
}
