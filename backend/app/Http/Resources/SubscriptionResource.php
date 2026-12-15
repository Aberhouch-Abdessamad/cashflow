<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class SubscriptionResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'status' => $this->status,
            'billing_cycle' => $this->billing_cycle,
            'amount' => $this->amount,
            'currency' => $this->currency,
            'trial_ends_at' => $this->trial_ends_at?->toIso8601String(),
            'starts_at' => $this->starts_at?->toIso8601String(),
            'ends_at' => $this->ends_at?->toIso8601String(),
            'cancelled_at' => $this->cancelled_at?->toIso8601String(),
            'grants_access' => $this->grantsAccess(),
            'notes' => $this->notes,
            'plan' => new PlanResource($this->whenLoaded('plan')),
            'company' => $this->whenLoaded('company', fn () => ['id' => $this->company->id, 'uuid' => $this->company->uuid, 'name' => $this->company->name]),
            'created_at' => $this->created_at?->toIso8601String(),
        ];
    }
}
