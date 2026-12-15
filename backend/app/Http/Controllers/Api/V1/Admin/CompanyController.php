<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Http\Controllers\Controller;
use App\Http\Resources\SubscriptionResource;
use App\Models\Company;
use App\Models\FinancialAccount;
use App\Models\Invoice;
use App\Models\Transaction;
use App\Services\AuditLogger;
use App\Services\RoleService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class CompanyController extends Controller
{
    public function __construct(private AuditLogger $audit, private RoleService $roles) {}

    public function index(Request $request): JsonResponse
    {
        $companies = Company::query()
            ->with(['owner:id,name,email', 'subscription.plan:id,name'])
            ->withCount('users')
            ->when($request->query('search'), fn ($q, $s) => $q->where(fn ($w) => $w->where('name', 'like', "%{$s}%")->orWhere('email', 'like', "%{$s}%")->orWhere('slug', 'like', "%{$s}%")))
            ->when($request->query('status'), fn ($q, $v) => $q->where('status', $v))
            ->when($request->query('plan_id'), fn ($q, $v) => $q->whereHas('subscription', fn ($s) => $s->where('plan_id', $v)))
            ->latest()->paginate($this->perPage(20));

        return $this->ok($companies->through(fn (Company $c) => [
            'id' => $c->uuid,
            'name' => $c->name,
            'email' => $c->email,
            'country' => $c->country,
            'currency' => $c->currency,
            'status' => $c->status,
            'users_count' => $c->users_count,
            'owner' => $c->owner ? ['id' => $c->owner->id, 'name' => $c->owner->name, 'email' => $c->owner->email] : null,
            'plan' => $c->subscription?->plan?->name,
            'subscription_status' => $c->subscription?->status,
            'created_at' => $c->created_at->toIso8601String(),
        ]));
    }

    public function show(string $uuid): JsonResponse
    {
        $company = Company::query()->where('uuid', $uuid)->with(['owner', 'subscription.plan'])->firstOrFail();

        $members = $company->users()->get()->map(fn ($u) => [
            'id' => $u->id, 'name' => $u->name, 'email' => $u->email, 'status' => $u->pivot->status,
            'role' => $this->roles->roleOf($u, $company), 'last_login_at' => $u->last_login_at?->toIso8601String(),
        ]);

        return $this->ok([
            'id' => $company->uuid,
            'name' => $company->name,
            'slug' => $company->slug,
            'email' => $company->email,
            'phone' => $company->phone,
            'country' => $company->country,
            'currency' => $company->currency,
            'industry' => $company->industry,
            'status' => $company->status,
            'suspension_reason' => $company->suspension_reason,
            'created_at' => $company->created_at->toIso8601String(),
            'owner' => $company->owner ? ['id' => $company->owner->id, 'name' => $company->owner->name, 'email' => $company->owner->email] : null,
            'subscription' => $company->subscription ? (new SubscriptionResource($company->subscription))->resolve() : null,
            'subscriptions' => SubscriptionResource::collection($company->subscriptions()->with('plan')->latest()->get())->resolve(),
            'members' => $members,
            // Aggregate usage only — platform admins do not browse tenant financial records.
            'usage' => [
                'accounts' => FinancialAccount::query()->forCompany($company->id)->count(),
                'transactions' => Transaction::query()->forCompany($company->id)->count(),
                'invoices' => Invoice::query()->forCompany($company->id)->count(),
                'last_activity' => \App\Models\AuditLog::query()->where('company_id', $company->id)->latest('id')->value('created_at'),
            ],
        ]);
    }

    public function updateStatus(Request $request, string $uuid): JsonResponse
    {
        $company = Company::query()->where('uuid', $uuid)->firstOrFail();
        $data = $request->validate([
            'status' => ['required', Rule::in(['active', 'suspended'])],
            'reason' => ['required_if:status,suspended', 'nullable', 'string', 'max:255'],
        ]);

        $old = $company->status;
        $company->forceFill(['status' => $data['status'], 'suspension_reason' => $data['status'] === 'suspended' ? $data['reason'] : null])->save();
        $this->audit->log('admin.company_status_changed', $company, ['status' => $old], ['status' => $data['status'], 'reason' => $data['reason'] ?? null], null, $company->id);

        return $this->message($data['status'] === 'suspended' ? 'Company suspended.' : 'Company reactivated.');
    }
}
