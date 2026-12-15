<?php

namespace App\Http\Requests\Finance;

use Illuminate\Foundation\Http\FormRequest;

class ReconcileRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user()->can('accounts.reconcile');
    }

    public function rules(): array
    {
        return [
            'statement_date' => ['required', 'date', 'before_or_equal:today'],
            'statement_balance' => MoneyRules::any(),
            'create_adjustment' => ['boolean'],
            'notes' => ['nullable', 'string', 'max:1000'],
        ];
    }
}
