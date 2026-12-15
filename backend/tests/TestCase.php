<?php

namespace Tests;

use App\Models\Company;
use App\Models\FinancialAccount;
use App\Models\User;
use App\Services\CompanyService;
use App\Services\RoleService;
use App\Support\CurrentCompany;
use Database\Seeders\PlanSeeder;
use Database\Seeders\RolesAndPermissionsSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Foundation\Testing\TestCase as BaseTestCase;
use Illuminate\Support\Facades\Notification;

abstract class TestCase extends BaseTestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed([RolesAndPermissionsSeeder::class, PlanSeeder::class]);
        Notification::fake();
    }

    /** Creates a company owned by a new user. Returns [company, owner]. */
    protected function createCompany(string $name = 'Acme Inc', string $currency = 'USD'): array
    {
        $owner = User::factory()->create();
        $company = app(CompanyService::class)->create($owner, ['name' => $name, 'currency' => $currency]);
        $company->subscription->forceFill(['plan_id' => \App\Models\Plan::query()->where('slug', 'scale')->value('id')])->save();

        return [$company->fresh(), $owner->fresh()];
    }

    protected function addMember(Company $company, string $role): User
    {
        $user = User::factory()->create();
        $company->users()->attach($user->id, ['status' => 'active', 'joined_at' => now()]);
        app(RoleService::class)->assign($user, $company, $role);

        return $user;
    }

    /** Authenticated JSON request in a company context. */
    protected function as(User $user, Company $company): static
    {
        $this->app->make(CurrentCompany::class)->set(null);

        return $this->actingAs($user, 'sanctum')->withHeaders(['X-Company-Id' => $company->uuid, 'Accept' => 'application/json']);
    }

    /** Run code inside a tenant context (for direct service / model calls in tests). */
    protected function inCompany(Company $company, callable $fn): mixed
    {
        $current = $this->app->make(CurrentCompany::class);
        $previous = $current->get();
        $current->set($company);
        setPermissionsTeamId($company->id);
        try {
            return $fn();
        } finally {
            $current->set($previous);
        }
    }

    protected function account(Company $company, string $opening = '1000.00', string $type = 'bank', ?string $name = null): FinancialAccount
    {
        return $this->inCompany($company, function () use ($company, $opening, $type, $name) {
            $a = new FinancialAccount;
            $a->fill(['name' => $name ?? 'Account '.uniqid(), 'type' => $type, 'currency' => $company->currency, 'is_active' => true]);
            $a->forceFill(['opening_balance' => $opening, 'current_balance' => $opening, 'opening_date' => now()->subMonth()->toDateString()])->save();

            return $a;
        });
    }
}
