<?php

namespace App\Services;

use App\Models\Company;
use App\Models\User;
use Spatie\Permission\Models\Permission;
use Spatie\Permission\Models\Role;
use Spatie\Permission\PermissionRegistrar;

/**
 * Company-level roles. Roles are global definitions (company_id NULL) whose
 * assignments are scoped per company through Spatie "teams".
 */
class RoleService
{
    public function sync(): void
    {
        app(PermissionRegistrar::class)->forgetCachedPermissions();
        $previousTeam = getPermissionsTeamId();
        setPermissionsTeamId(null);

        $all = array_keys(config('flowcash.permissions'));
        foreach ($all as $name) {
            Permission::findOrCreate($name, 'web');
        }

        foreach (config('flowcash.role_permissions') as $roleName => $perms) {
            $role = Role::query()->firstOrCreate(['name' => $roleName, 'guard_name' => 'web', 'company_id' => null]);
            $role->syncPermissions($perms === ['*'] ? $all : $perms);
        }

        app(PermissionRegistrar::class)->forgetCachedPermissions();
        setPermissionsTeamId($previousTeam);
    }

    public function assign(User $user, Company $company, string $role): void
    {
        if (! array_key_exists($role, config('flowcash.roles'))) {
            throw new \InvalidArgumentException("Unknown role [{$role}].");
        }

        if (! Role::query()->where('name', $role)->whereNull('company_id')->exists()) {
            $this->sync();
        }

        $this->inCompany($company, function () use ($user, $role) {
            $user->unsetRelation('roles');
            $user->syncRoles([$role]);
        });
    }

    public function roleOf(User $user, Company $company): ?string
    {
        return $this->inCompany($company, function () use ($user) {
            $user->unsetRelation('roles');

            return $user->getRoleNames()->first();
        });
    }

    public function permissionsOf(User $user, Company $company): array
    {
        return $this->inCompany($company, function () use ($user) {
            $user->unsetRelation('roles')->unsetRelation('permissions');

            return $user->getAllPermissions()->pluck('name')->values()->all();
        });
    }

    public function removeFrom(User $user, Company $company): void
    {
        $this->inCompany($company, function () use ($user) {
            $user->unsetRelation('roles');
            $user->syncRoles([]);
            $user->syncPermissions([]);
        });
    }

    /** Runs a callback with Spatie's team context temporarily set to $company. */
    public function inCompany(Company $company, callable $callback): mixed
    {
        $previous = getPermissionsTeamId();
        setPermissionsTeamId($company->id);
        try {
            return $callback();
        } finally {
            setPermissionsTeamId($previous);
        }
    }
}
