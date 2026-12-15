<?php

namespace App\Http\Controllers\Api\V1;

use App\Exceptions\FinancialOperationException;
use App\Http\Controllers\Controller;
use App\Http\Requests\Company\InviteMemberRequest;
use App\Http\Requests\Company\UpdateMemberRequest;
use App\Models\CompanyInvitation;
use App\Models\User;
use App\Notifications\MemberInvited;
use App\Services\AuditLogger;
use App\Services\PlanLimitService;
use App\Services\RoleService;
use App\Support\CurrentCompany;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Str;

class MemberController extends Controller
{
    public function __construct(
        private CurrentCompany $current,
        private RoleService $roles,
        private PlanLimitService $limits,
        private AuditLogger $audit,
    ) {}

    public function index(Request $request): JsonResponse
    {
        $company = $this->current->require();
        $search = trim((string) $request->query('search'));

        $members = $company->users()
            ->when($search, fn ($q) => $q->where(fn ($w) => $w->where('users.name', 'like', "%{$search}%")->orWhere('users.email', 'like', "%{$search}%")))
            ->orderBy('users.name')
            ->get();

        $departments = \App\Models\Department::query()->pluck('name', 'id');

        $data = $members->map(fn (User $u) => [
            'id' => $u->id,
            'name' => $u->name,
            'email' => $u->email,
            'avatar_url' => $u->avatarUrl(),
            'role' => $this->roles->roleOf($u, $company),
            'status' => $u->pivot->status,
            'job_title' => $u->pivot->job_title,
            'department_id' => $u->pivot->department_id,
            'department' => $u->pivot->department_id ? ($departments[$u->pivot->department_id] ?? null) : null,
            'joined_at' => optional($u->pivot->joined_at)->toIso8601String(),
            'is_owner' => $company->owner_id === $u->id,
            'last_login_at' => $u->last_login_at?->toIso8601String(),
        ]);

        $invitations = CompanyInvitation::query()->whereNull('accepted_at')->latest()->get()->map(fn ($i) => [
            'id' => $i->id,
            'email' => $i->email,
            'role' => $i->role,
            'expires_at' => $i->expires_at->toIso8601String(),
            'expired' => $i->expires_at->isPast(),
            'created_at' => $i->created_at->toIso8601String(),
        ]);

        return $this->ok(['members' => $data, 'invitations' => $invitations, 'roles' => config('flowcash.roles')]);
    }

    public function invite(InviteMemberRequest $request): JsonResponse
    {
        $company = $this->current->require();
        $email = $request->input('email');

        $existing = User::query()->where('email', $email)->first();
        if ($existing && $existing->belongsToCompany($company)) {
            throw FinancialOperationException::field('email', 'This person is already a member of the company.');
        }

        $this->limits->ensureCanAddUser($company);

        CompanyInvitation::query()->where('email', $email)->whereNull('accepted_at')->delete();

        $invitation = new CompanyInvitation;
        $invitation->fill($request->validated());
        $invitation->forceFill([
            'token' => Str::random(64),
            'invited_by' => $request->user()->id,
            'expires_at' => now()->addDays(7),
        ])->save();

        Notification::route('mail', $email)->notify(new MemberInvited(
            $company->name,
            $request->user()->name,
            config('flowcash.roles')[$invitation->role],
            $invitation->token,
        ));

        $this->audit->log('member.invited', $invitation, [], ['email' => $email, 'role' => $invitation->role]);

        return $this->created(['id' => $invitation->id, 'email' => $email, 'role' => $invitation->role], "Invitation sent to {$email}.");
    }

    public function revokeInvitation(CompanyInvitation $invitation): JsonResponse
    {
        abort_unless(request()->user()->can('members.manage'), 403);
        $this->audit->log('member.invitation_revoked', $invitation, [], ['email' => $invitation->email]);
        $invitation->delete();

        return $this->message('Invitation revoked.');
    }

    public function update(UpdateMemberRequest $request, int $userId): JsonResponse
    {
        $company = $this->current->require();
        $member = $company->users()->where('users.id', $userId)->firstOrFail();

        if ($company->owner_id === $member->id && ($request->has('role') || $request->input('status') === 'disabled')) {
            throw FinancialOperationException::field('role', "The company owner's role and access cannot be changed.", 403);
        }
        if ($member->id === $request->user()->id && $request->has('role')) {
            throw FinancialOperationException::field('role', 'You cannot change your own role.', 403);
        }

        $old = ['role' => $this->roles->roleOf($member, $company), 'status' => $member->pivot->status];

        $pivot = array_filter($request->only(['department_id', 'job_title', 'status']), fn ($v, $k) => $request->has($k), ARRAY_FILTER_USE_BOTH);
        if ($pivot) {
            $company->users()->updateExistingPivot($member->id, $pivot);
        }
        if ($request->filled('role')) {
            $this->roles->assign($member, $company, $request->input('role'));
        }
        // Disabling takes effect immediately: the tenant middleware rejects non-active memberships.

        $this->audit->log('member.updated', $member, $old, $request->only(['role', 'status', 'department_id', 'job_title']));

        return $this->message('Member updated.');
    }

    public function destroy(Request $request, int $userId): JsonResponse
    {
        abort_unless($request->user()->can('members.manage'), 403);
        $company = $this->current->require();
        $member = $company->users()->where('users.id', $userId)->firstOrFail();

        if ($company->owner_id === $member->id) {
            throw FinancialOperationException::field('user', 'The company owner cannot be removed.', 403);
        }
        if ($member->id === $request->user()->id) {
            throw FinancialOperationException::field('user', 'You cannot remove yourself. Ask another administrator.', 403);
        }

        $this->roles->removeFrom($member, $company);
        $company->users()->detach($member->id);
        if ((int) $member->current_company_id === $company->id) {
            $member->forceFill(['current_company_id' => null])->save();
        }

        $this->audit->log('member.removed', $member, [], ['email' => $member->email]);

        return $this->message('Member removed from the company.');
    }

    /** GET /roles — role catalogue with permissions (read-only). */
    public function roles(): JsonResponse
    {
        $all = config('flowcash.permissions');

        return $this->ok([
            'roles' => collect(config('flowcash.roles'))->map(fn ($label, $key) => [
                'key' => $key,
                'label' => $label,
                'permissions' => config('flowcash.role_permissions')[$key] === ['*'] ? array_keys($all) : config('flowcash.role_permissions')[$key],
            ])->values(),
            'permissions' => collect($all)->map(fn ($label, $key) => ['key' => $key, 'label' => $label])->values(),
        ]);
    }
}
