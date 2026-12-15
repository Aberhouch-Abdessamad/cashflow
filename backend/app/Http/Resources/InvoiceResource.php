<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class InvoiceResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'uuid' => $this->uuid,
            'number' => $this->number,
            'status' => $this->status,
            'issue_date' => $this->issue_date?->toDateString(),
            'due_date' => $this->due_date?->toDateString(),
            'days_overdue' => $this->isOpen() && $this->due_date?->isPast() ? (int) $this->due_date->diffInDays(today()) : 0,
            'currency' => $this->currency,
            'discount_type' => $this->discount_type,
            'discount_value' => $this->discount_value,
            'subtotal' => $this->subtotal,
            'discount_total' => $this->discount_total,
            'tax_total' => $this->tax_total,
            'total' => $this->total,
            'amount_paid' => $this->amount_paid,
            'balance_due' => $this->balance_due,
            'reference' => $this->reference,
            'notes' => $this->notes,
            'terms' => $this->terms,
            'sent_at' => $this->sent_at?->toIso8601String(),
            'paid_at' => $this->paid_at?->toIso8601String(),
            'voided_at' => $this->voided_at?->toIso8601String(),
            'void_reason' => $this->void_reason,
            'customer' => $this->whenLoaded('customer', fn () => [
                'id' => $this->customer->id,
                'name' => $this->customer->name,
                'email' => $this->customer->email,
                'company_name' => $this->customer->company_name,
                'address' => $this->customer->address,
                'city' => $this->customer->city,
                'country' => $this->customer->country,
                'tax_number' => $this->customer->tax_number,
            ]),
            'items' => $this->whenLoaded('items', fn () => $this->items->map(fn ($i) => [
                'id' => $i->id,
                'description' => $i->description,
                'quantity' => $i->quantity,
                'unit_price' => $i->unit_price,
                'discount_rate' => $i->discount_rate,
                'tax_rate' => $i->tax_rate,
                'line_subtotal' => $i->line_subtotal,
                'line_discount' => $i->line_discount,
                'line_tax' => $i->line_tax,
                'line_total' => $i->line_total,
            ])),
            'payments' => InvoicePaymentResource::collection($this->whenLoaded('payments')),
            'attachments' => AttachmentResource::collection($this->whenLoaded('attachments')),
            'created_by' => $this->whenLoaded('creator', fn () => $this->creator?->name),
            'is_editable' => $this->isEditable(),
            'created_at' => $this->created_at?->toIso8601String(),
        ];
    }
}
