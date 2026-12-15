<?php

namespace App\Services;

use App\Models\Company;
use App\Models\User;
use App\Notifications\FlowcashNotification;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Notification;

/**
 * Resolves which company members should receive a notification and dispatches it.
 */
class NotificationTargets
{
    public function __construct(private RoleService $roles) {}

    /** Active members of a company holding a permission (owner/admin hold all permissions). */
    public function withPermission(int $companyId, string $permission, ?int $exceptUserId = null): Collection
    {
        $company = Company::query()->find($companyId);
        if (! $company) {
            return collect();
        }

        return $company->users()
            ->wherePivot('status', 'active')
            ->where('users.is_active', true)
            ->get()
            ->filter(fn (User $u) => $u->id !== $exceptUserId
                && in_array($permission, $this->roles->permissionsOf($u, $company), true))
            ->values();
    }

    public function send(iterable $users, FlowcashNotification $notification): void
    {
        $users = collect($users)->filter();
        if ($users->isEmpty()) {
            return;
        }

        FlowcashNotification::preloadPreferences($users);
        Notification::send($users, $notification);
    }
}
