<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class CategoryResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'name' => $this->name,
            'type' => $this->type,
            'color' => $this->color,
            'parent_id' => $this->parent_id,
            'is_active' => $this->is_active,
            'transactions_count' => $this->whenCounted('transactions'),
        ];
    }
}
