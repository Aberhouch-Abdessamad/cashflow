<?php

namespace App\Http\Requests\Finance;

use Illuminate\Foundation\Http\FormRequest;

class AdjustBalanceRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user()->can('transactions.reverse');
    }

    public function rules(): array
    {
        return [
            'target_balance' => MoneyRules::any(),
            'reason' => ['required', 'string', 'min:3', 'max:250'],
        ];
    }
}
