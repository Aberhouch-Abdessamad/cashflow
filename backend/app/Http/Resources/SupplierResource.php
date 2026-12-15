<?php

namespace App\Http\Resources;

use App\Support\Money;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class SupplierResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $attrs = $this->resource->getAttributes();

        return [
            'id' => $this->id,
            'name' => $this->name,
            'email' => $this->email,
            'phone' => $this->phone,
            'contact_person' => $this->contact_person,
            'tax_number' => $this->tax_number,
            'address' => $this->address,
            'city' => $this->city,
            'country' => $this->country,
            'bank_details' => $this->bank_details,
            'notes' => $this->notes,
            'is_active' => $this->is_active,
            'outstanding_liabilities' => $this->when(array_key_exists('outstanding_liabilities', $attrs), fn () => Money::str($attrs['outstanding_liabilities'] ?? '0')),
            'total_paid' => $this->when(array_key_exists('total_paid', $attrs), fn () => Money::str($attrs['total_paid'] ?? '0')),
            'expenses_count' => $this->whenCounted('expenses'),
            'created_at' => $this->created_at?->toIso8601String(),
        ];
    }
}
