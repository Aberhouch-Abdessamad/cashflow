<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class FinancialAccountResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'name' => $this->name,
            'type' => $this->type,
            'currency' => $this->currency,
            'bank_name' => $this->bank_name,
            'account_number_masked' => $this->account_number_last4 ? '•••• '.$this->account_number_last4 : null,
            'color' => $this->color,
            'opening_balance' => $this->opening_balance,
            'opening_date' => $this->opening_date?->toDateString(),
            'current_balance' => $this->current_balance,
            'last_reconciled_at' => $this->last_reconciled_at?->toDateString(),
            'last_reconciled_balance' => $this->last_reconciled_balance,
            'is_active' => $this->is_active,
            'description' => $this->description,
            'transactions_count' => $this->whenCounted('transactions'),
            'created_at' => $this->created_at?->toIso8601String(),
        ];
    }
}
