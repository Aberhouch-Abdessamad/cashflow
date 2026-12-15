<?php

namespace Tests\Feature;

use Tests\TestCase;

class PermissionTest extends TestCase
{
    public function test_viewer_can_read_but_not_write(): void
    {
        [$company] = $this->createCompany();
        $viewer = $this->addMember($company, 'viewer');

        $this->as($viewer, $company)->getJson('/api/v1/accounts')->assertOk();
        $this->as($viewer, $company)->postJson('/api/v1/accounts', [
            'name' => 'X', 'type' => 'bank', 'currency' => 'USD', 'opening_date' => now()->toDateString(),
        ])->assertStatus(403);
        $this->as($viewer, $company)->postJson('/api/v1/customers', ['name' => 'X'])->assertStatus(403);
    }

    public function test_employee_cannot_see_financial_accounts(): void
    {
        [$company] = $this->createCompany();
        $employee = $this->addMember($company, 'employee');

        $this->as($employee, $company)->getJson('/api/v1/accounts')->assertStatus(403);
        $this->as($employee, $company)->getJson('/api/v1/reports/profit-loss')->assertStatus(403);
        $this->as($employee, $company)->getJson('/api/v1/expenses')->assertOk();
    }

    public function test_roles_are_scoped_per_company(): void
    {
        [$a] = $this->createCompany('Alpha');
        [$b] = $this->createCompany('Beta');
        $user = $this->addMember($a, 'accountant');
        $b->users()->attach($user->id, ['status' => 'active', 'joined_at' => now()]);
        app(\App\Services\RoleService::class)->assign($user, $b, 'viewer');

        $this->as($user, $a)->postJson('/api/v1/customers', ['name' => 'OK'])->assertCreated();
        $this->as($user, $b)->postJson('/api/v1/customers', ['name' => 'Nope'])->assertStatus(403);
    }

    public function test_only_super_admins_reach_admin_api(): void
    {
        [$company, $owner] = $this->createCompany();
        $this->actingAs($owner, 'sanctum')->getJson('/api/v1/admin/overview')->assertStatus(403);

        $owner->forceFill(['is_super_admin' => true])->save();
        $this->actingAs($owner->fresh(), 'sanctum')->getJson('/api/v1/admin/overview')->assertOk();
    }

    public function test_disabled_membership_blocks_access(): void
    {
        [$company] = $this->createCompany();
        $member = $this->addMember($company, 'accountant');
        $company->users()->updateExistingPivot($member->id, ['status' => 'disabled']);

        $this->as($member, $company)->getJson('/api/v1/dashboard')->assertStatus(403);
    }

    public function test_owner_role_cannot_be_changed(): void
    {
        [$company, $owner] = $this->createCompany();
        $admin = $this->addMember($company, 'admin');

        $this->as($admin, $company)->patchJson("/api/v1/members/{$owner->id}", ['role' => 'viewer'])->assertStatus(403);
    }
}
