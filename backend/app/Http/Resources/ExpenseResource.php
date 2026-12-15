<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class ExpenseResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $user = $request->user();

        return [
            'id' => $this->id,
            'uuid' => $this->uuid,
            'reference' => $this->reference,
            'title' => $this->title,
            'description' => $this->description,
            'amount' => $this->amount,
            'tax_amount' => $this->tax_amount,
            'currency' => $this->currency,
            'expense_date' => $this->expense_date?->toDateString(),
            'due_date' => $this->due_date?->toDateString(),
            'vendor_invoice_number' => $this->vendor_invoice_number,
            'status' => $this->status,
            'rejection_reason' => $this->rejection_reason,
            'approved_at' => $this->approved_at?->toIso8601String(),
            'rejected_at' => $this->rejected_at?->toIso8601String(),
            'processed_at' => $this->processed_at?->toIso8601String(),
            'transaction_id' => $this->transaction_id,
            'requester' => $this->whenLoaded('requester', fn () => ['id' => $this->requester->id, 'name' => $this->requester->name]),
            'supplier' => $this->whenLoaded('supplier', fn () => $this->supplier ? ['id' => $this->supplier->id, 'name' => $this->supplier->name] : null),
            'category' => $this->whenLoaded('category', fn () => $this->category ? ['id' => $this->category->id, 'name' => $this->category->name, 'color' => $this->category->color] : null),
            'department' => $this->whenLoaded('department', fn () => $this->department ? ['id' => $this->department->id, 'name' => $this->department->name] : null),
            'approver' => $this->whenLoaded('approver', fn () => $this->approver?->name),
            'rejecter' => $this->whenLoaded('rejecter', fn () => $this->rejecter?->name),
            'processor' => $this->whenLoaded('processor', fn () => $this->processor?->name),
            'account' => $this->whenLoaded('account', fn () => $this->account ? ['id' => $this->account->id, 'name' => $this->account->name] : null),
            'attachments' => AttachmentResource::collection($this->whenLoaded('attachments')),
            'attachments_count' => $this->whenCounted('attachments'),
            'can' => $user ? [
                'update' => $user->can('update', $this->resource),
                'approve' => $user->can('approve', $this->resource),
                'process' => $user->can('process', $this->resource),
                'cancel' => $user->can('cancel', $this->resource),
            ] : null,
            'created_at' => $this->created_at?->toIso8601String(),
        ];
    }
}
