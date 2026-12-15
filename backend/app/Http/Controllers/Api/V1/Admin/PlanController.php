<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Http\Controllers\Controller;
use App\Http\Resources\PlanResource;
use App\Models\Plan;
use App\Services\AuditLogger;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class PlanController extends Controller
{
    public function __construct(private AuditLogger $audit) {}

    public function index(): JsonResponse
    {
        return $this->ok(PlanResource::collection(Plan::query()->withCount('subscriptions')->orderBy('sort_order')->get()));
    }

    public function store(Request $request): JsonResponse
    {
        $plan = Plan::query()->create($this->validated($request));
        $this->audit->log('admin.plan_created', $plan, [], $plan->only(['name', 'price_monthly']));

        return $this->created(new PlanResource($plan));
    }

    public function update(Request $request, Plan $plan): JsonResponse
    {
        $old = $plan->only(['name', 'price_monthly', 'price_yearly', 'is_active']);
        $plan->update($this->validated($request, $plan));
        $this->audit->log('admin.plan_updated', $plan, $old, $plan->only(['name', 'price_monthly', 'price_yearly', 'is_active']));

        return $this->ok(new PlanResource($plan), 'Plan updated. Existing subscriptions keep their current price until changed.');
    }

    public function destroy(Plan $plan): JsonResponse
    {
        abort_if($plan->subscriptions()->exists(), 409, 'This plan has subscriptions. Deactivate it instead.');
        $this->audit->log('admin.plan_deleted', $plan, $plan->only('name'));
        $plan->delete();

        return $this->message('Plan deleted.');
    }

    private function validated(Request $request, ?Plan $plan = null): array
    {
        return $request->validate([
            'name' => ['required', 'string', 'max:100'],
            'slug' => ['required', 'string', 'max:60', 'alpha_dash', Rule::unique('plans')->ignore($plan)],
            'description' => ['nullable', 'string', 'max:255'],
            'price_monthly' => ['required', 'numeric', 'decimal:0,2', 'gte:0'],
            'price_yearly' => ['required', 'numeric', 'decimal:0,2', 'gte:0'],
            'currency' => ['required', 'string', 'size:3'],
            'max_users' => ['nullable', 'integer', 'min:1'],
            'max_accounts' => ['nullable', 'integer', 'min:1'],
            'max_invoices_per_month' => ['nullable', 'integer', 'min:1'],
            'features' => ['nullable', 'array', 'max:20'],
            'features.*' => ['string', 'max:120'],
            'is_active' => ['boolean'],
            'is_public' => ['boolean'],
            'is_featured' => ['boolean'],
            'sort_order' => ['nullable', 'integer', 'min:0'],
        ]);
    }
}
