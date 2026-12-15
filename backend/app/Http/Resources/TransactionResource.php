<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class TransactionResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'uuid' => $this->uuid,
            'reference' => $this->reference,
            'type' => $this->type,
            'direction' => $this->direction,
            'amount' => $this->amount,
            'signed_amount' => $this->signedAmount(),
            'tax_amount' => $this->tax_amount,
            'balance_after' => $this->balance_after,
            'date' => $this->date?->toDateString(),
            'description' => $this->description,
            'payment_method' => $this->payment_method,
            'status' => $this->status,
            'reversal_reason' => $this->reversal_reason,
            'reversal_of_id' => $this->reversal_of_id,
            'reversed_by_id' => $this->reversed_by_id,
            'source_type' => $this->source_type,
            'source_id' => $this->source_id,
            'account' => $this->whenLoaded('account', fn () => ['id' => $this->account->id, 'name' => $this->account->name, 'currency' => $this->account->currency, 'type' => $this->account->type]),
            'category' => $this->whenLoaded('category', fn () => $this->category ? ['id' => $this->category->id, 'name' => $this->category->name, 'color' => $this->category->color] : null),
            'department' => $this->whenLoaded('department', fn () => $this->department ? ['id' => $this->department->id, 'name' => $this->department->name] : null),
            'customer' => $this->whenLoaded('customer', fn () => $this->customer ? ['id' => $this->customer->id, 'name' => $this->customer->name] : null),
            'supplier' => $this->whenLoaded('supplier', fn () => $this->supplier ? ['id' => $this->supplier->id, 'name' => $this->supplier->name] : null),
            'created_by' => $this->whenLoaded('creator', fn () => $this->creator?->name),
            'attachments' => AttachmentResource::collection($this->whenLoaded('attachments')),
            'attachments_count' => $this->whenCounted('attachments'),
            'can_reverse' => $this->status === 'posted' && $this->type !== 'reversal',
            'created_at' => $this->created_at?->toIso8601String(),
        ];
    }
}
