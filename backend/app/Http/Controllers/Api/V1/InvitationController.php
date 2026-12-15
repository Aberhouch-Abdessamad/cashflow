<?php

namespace App\Http\Controllers\Api\V1;

use App\Exceptions\FinancialOperationException;
use App\Http\Controllers\Controller;
use App\Http\Requests\Auth\AcceptInvitationRequest;
use App\Models\CompanyInvitation;
use App\Models\User;
use App\Services\AuditLogger;
use App\Services\PlanLimitService;
use App\Services\RoleService;
use App\Services\SessionService;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\ValidationException;

class InvitationController extends Controller
{
    public function __construct(
        private RoleService $roles,
        private SessionService $session,
        private PlanLimitService $limits,
        private AuditLogger $audit,
    ) {}

    /** GET /invitations/{token} — public preview of an invitation. */
    public function show(string $token): JsonResponse
    {
        $inv = $this->find($token);

        return $this->ok([
            'email' => $inv->email,
            'company' => $inv->company->name,
            'role' => config('flowcash.roles')[$inv->role] ?? $inv->role,
            'inviter' => $inv->inviter?->name,
            'has_account' => User::query()->where('email', $inv->email)->exists(),
            'expires_at' => $inv->expires_at->toIso8601String(),
        ]);
    }

    /** POST /invitations/accept — creates the account if needed, joins the company, returns a session. */
    public function accept(AcceptInvitationRequest $request): JsonResponse
    {
        $inv = $this->find($request->input('token'));
        $company = $inv->company;

        $user = User::query()->where('email', $inv->email)->first();

        if ($user) {
            if (! $request->filled('password') || ! Hash::check($request->input('password'), $user->password)) {
                throw ValidationException::withMessages(['password' => ['Enter the password of your existing FLOWCASH account.']]);
            }
        } elseif (! $request->filled('name') || ! $request->filled('password')) {
            throw ValidationException::withMessages(['name' => ['Your name and a password are required to create your account.']]);
        }

        $this->limits->ensureCanAddUser($company->loadMissing('subscription.plan'));

        $user = DB::transaction(function () use ($user, $request, $inv, $company) {
            if (! $user) {
                $user = User::query()->create([
                    'name' => $request->input('name'),
                    'email' => $inv->email,
                    'password' => $request->input('password'),
                ]);
                // The invitation e-mail proves ownership of the address.
                $user->forceFill(['email_verified_at' => now()])->save();
            }

            $company->users()->syncWithoutDetaching([$user->id => [
                'status' => 'active',
                'department_id' => $inv->department_id,
                'invited_by' => $inv->invited_by,
                'joined_at' => now(),
            ]]);
            $this->roles->assign($user, $company, $inv->role);

            $inv->forceFill(['accepted_at' => now()])->save();
            $user->forceFill(['current_company_id' => $company->id])->save();

            return $user;
        });

        $this->audit->log('member.joined', $user, [], ['role' => $inv->role], null, $company->id, $user->id);

        return $this->ok([
            'token' => $user->createToken('web')->plainTextToken,
            'session' => $this->session->payload($user->fresh(), $company),
        ], "Welcome to {$company->name}!");
    }

    private function find(string $token): CompanyInvitation
    {
        $inv = CompanyInvitation::query()->withoutGlobalScope('company')->with(['company', 'inviter'])->where('token', $token)->first();

        if (! $inv || $inv->accepted_at || $inv->expires_at->isPast() || ! $inv->company) {
            throw new FinancialOperationException('This invitation is invalid or has expired.', [], 404);
        }

        return $inv;
    }
}
