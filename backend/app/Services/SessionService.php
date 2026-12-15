<?php

namespace App\Services;

use App\Http\Resources\CompanyResource;
use App\Http\Resources\SubscriptionResource;
use App\Http\Resources\UserResource;
use App\Models\Company;
use App\Models\PlatformSetting;
use App\Models\User;

/**
 * Builds the authenticated session payload consumed by the SPA:
 * user, companies (with role), current company (role, permissions, subscription, usage).
 */
class SessionService
{
    public function __construct(private RoleService $roles, private PlanLimitService $limits) {}

    public function payload(User $user, ?Company $preferred = null): array
    {
        $companies = $user->activeCompanies()->orderBy('name')->get();

        $current = $preferred && $companies->contains('id', $preferred->id)
            ? $companies->firstWhere('id', $preferred->id)
            : ($companies->firstWhere('id', $user->current_company_id) ?? $companies->first());

        if ($current && (int) $user->current_company_id !== $current->id) {
            $user->forceFill(['current_company_id' => $current->id])->saveQuietly();
        }

        return [
            'user' => (new UserResource($user))->resolve(),
            'companies' => $companies->map(fn (Company $c) => [
                'id' => $c->uuid,
                'name' => $c->name,
                'logo_url' => $c->logoUrl(),
                'currency' => $c->currency,
                'status' => $c->status,
                'role' => $this->roles->roleOf($user, $c),
            ])->values(),
            'current_company' => $current ? $this->companyContext($user, $current) : null,
            'platform' => [
                'name' => PlatformSetting::get('platform_name', 'FLOWCASH'),
                'maintenance_banner' => PlatformSetting::get('maintenance_banner'),
            ],
        ];
    }

    public function companyContext(User $user, Company $company): array
    {
        $company->loadMissing('subscription.plan');

        return array_merge((new CompanyResource($company))->resolve(), [
            'role' => $this->roles->roleOf($user, $company),
            'permissions' => $this->roles->permissionsOf($user, $company),
            'is_owner' => $company->owner_id === $user->id,
            'subscription' => $company->subscription ? (new SubscriptionResource($company->subscription))->resolve() : null,
            'usage' => $this->limits->usage($company),
        ]);
    }
}
