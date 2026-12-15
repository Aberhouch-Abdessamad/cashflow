<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class TransferResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'reference' => $this->reference,
            'amount' => $this->amount,
            'date' => $this->date?->toDateString(),
            'description' => $this->description,
            'status' => $this->status,
            'from_account' => $this->whenLoaded('fromAccount', fn () => ['id' => $this->fromAccount->id, 'name' => $this->fromAccount->name, 'currency' => $this->fromAccount->currency]),
            'to_account' => $this->whenLoaded('toAccount', fn () => ['id' => $this->toAccount->id, 'name' => $this->toAccount->name, 'currency' => $this->toAccount->currency]),
            'created_by' => $this->whenLoaded('creator', fn () => $this->creator?->name),
            'created_at' => $this->created_at?->toIso8601String(),
        ];
    }
}
