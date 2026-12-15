<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class ReconciliationResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'statement_date' => $this->statement_date?->toDateString(),
            'statement_balance' => $this->statement_balance,
            'system_balance' => $this->system_balance,
            'difference' => $this->difference,
            'status' => $this->status,
            'notes' => $this->notes,
            'account' => $this->whenLoaded('account', fn () => ['id' => $this->account->id, 'name' => $this->account->name, 'currency' => $this->account->currency]),
            'reconciled_by' => $this->whenLoaded('reconciler', fn () => $this->reconciler?->name),
            'adjustment_transaction_id' => $this->adjustment_transaction_id,
            'created_at' => $this->created_at?->toIso8601String(),
        ];
    }
}
