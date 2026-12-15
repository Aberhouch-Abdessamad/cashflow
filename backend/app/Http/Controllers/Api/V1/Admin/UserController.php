<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Services\AuditLogger;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Password;

class UserController extends Controller
{
    public function __construct(private AuditLogger $audit) {}

    public function index(Request $request): JsonResponse
    {
        $users = User::query()
            ->withCount('companies')
            ->when($request->query('search'), fn ($q, $s) => $q->where(fn ($w) => $w->where('name', 'like', "%{$s}%")->orWhere('email', 'like', "%{$s}%")))
            ->when($request->query('status') === 'active', fn ($q) => $q->where('is_active', true))
            ->when($request->query('status') === 'disabled', fn ($q) => $q->where('is_active', false))
            ->when($request->boolean('admins'), fn ($q) => $q->where('is_super_admin', true))
            ->when($request->query('unverified'), fn ($q) => $q->whereNull('email_verified_at'))
            ->latest()->paginate($this->perPage(20));

        return $this->ok($users->through(fn (User $u) => [
            'id' => $u->id,
            'name' => $u->name,
            'email' => $u->email,
            'is_active' => $u->is_active,
            'is_super_admin' => $u->is_super_admin,
            'email_verified' => $u->email_verified_at !== null,
            'companies_count' => $u->companies_count,
            'last_login_at' => $u->last_login_at?->toIso8601String(),
            'created_at' => $u->created_at->toIso8601String(),
        ]));
    }

    public function show(User $user): JsonResponse
    {
        return $this->ok([
            'id' => $user->id,
            'name' => $user->name,
            'email' => $user->email,
            'phone' => $user->phone,
            'is_active' => $user->is_active,
            'is_super_admin' => $user->is_super_admin,
            'email_verified' => $user->email_verified_at !== null,
            'last_login_at' => $user->last_login_at?->toIso8601String(),
            'last_login_ip' => $user->last_login_ip,
            'created_at' => $user->created_at->toIso8601String(),
            'companies' => $user->companies()->get()->map(fn ($c) => ['id' => $c->uuid, 'name' => $c->name, 'status' => $c->pivot->status]),
            'sessions' => $user->tokens()->count(),
        ]);
    }

    public function update(Request $request, User $user): JsonResponse
    {
        $data = $request->validate([
            'is_active' => ['sometimes', 'boolean'],
            'is_super_admin' => ['sometimes', 'boolean'],
        ]);

        abort_if($user->id === $request->user()->id && (($data['is_active'] ?? true) === false || ($data['is_super_admin'] ?? true) === false), 422, 'You cannot disable or demote your own account.');

        $old = $user->only(['is_active', 'is_super_admin']);
        $user->forceFill($data)->save();
        if (($data['is_active'] ?? true) === false) {
            $user->tokens()->delete();
        }

        $this->audit->log('admin.user_updated', $user, $old, $data);

        return $this->message('User updated.');
    }

    public function sendPasswordReset(User $user): JsonResponse
    {
        Password::sendResetLink(['email' => $user->email]);
        $this->audit->log('admin.user_password_reset_sent', $user);

        return $this->message('Password reset link sent.');
    }

    public function revokeSessions(User $user): JsonResponse
    {
        $user->tokens()->delete();
        $this->audit->log('admin.user_sessions_revoked', $user);

        return $this->message('All sessions revoked.');
    }
}
