<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** @mixin \App\Models\LedgerAccount */
class LedgerAccountResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'code' => $this->code,
            'name' => $this->name,
            'type' => $this->type,
            'subtype' => $this->subtype,
            'parent_id' => $this->parent_id,
            'financial_account_id' => $this->financial_account_id,
            'category_id' => $this->category_id,
            'is_system' => $this->is_system,
            'is_active' => $this->is_active,
            'description' => $this->description,
            'balance' => $this->when(isset($this->resource->balance), fn () => $this->resource->balance),
        ];
    }
}
