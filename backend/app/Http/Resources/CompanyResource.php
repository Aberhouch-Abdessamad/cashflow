<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class CompanyResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->uuid,
            'name' => $this->name,
            'slug' => $this->slug,
            'email' => $this->email,
            'phone' => $this->phone,
            'website' => $this->website,
            'address' => $this->address,
            'city' => $this->city,
            'country' => $this->country,
            'tax_number' => $this->tax_number,
            'industry' => $this->industry,
            'currency' => $this->currency,
            'fiscal_year_start' => $this->fiscal_year_start,
            'accounting_enabled' => (bool) $this->accounting_enabled,
            'logo_url' => $this->logoUrl(),
            'invoice_prefix' => $this->invoice_prefix,
            'next_invoice_number' => $this->next_invoice_number,
            'expense_prefix' => $this->expense_prefix,
            'default_payment_terms' => $this->default_payment_terms,
            'default_tax_rate' => $this->default_tax_rate,
            'invoice_notes' => $this->invoice_notes,
            'invoice_terms' => $this->invoice_terms,
            'status' => $this->status,
            'created_at' => $this->created_at?->toIso8601String(),
        ];
    }
}
