<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class InvoicePaymentResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'amount' => $this->amount,
            'payment_date' => $this->payment_date?->toDateString(),
            'method' => $this->method,
            'reference' => $this->reference,
            'notes' => $this->notes,
            'status' => $this->status,
            'transaction_id' => $this->transaction_id,
            'account' => $this->whenLoaded('account', fn () => ['id' => $this->account->id, 'name' => $this->account->name]),
            'recorded_by' => $this->whenLoaded('recorder', fn () => $this->recorder?->name),
            'invoice' => $this->whenLoaded('invoice', fn () => ['id' => $this->invoice->id, 'number' => $this->invoice->number]),
            'created_at' => $this->created_at?->toIso8601String(),
        ];
    }
}
