<?php

namespace App\Http\Controllers\Api\V1\Auth;

use App\Http\Controllers\Controller;
use App\Http\Requests\Auth\ForgotPasswordRequest;
use App\Http\Requests\Auth\LoginRequest;
use App\Http\Requests\Auth\RegisterRequest;
use App\Http\Requests\Auth\ResetPasswordRequest;
use App\Models\Plan;
use App\Models\PlatformSetting;
use App\Models\User;
use App\Services\AuditLogger;
use App\Services\CompanyService;
use App\Services\Security\TwoFactorService;
use App\Services\SessionService;
use Illuminate\Auth\Events\PasswordReset;
use Illuminate\Auth\Events\Registered;
use Illuminate\Auth\Events\Verified;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Password;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class AuthController extends Controller
{
    public function __construct(
        private CompanyService $companies,
        private SessionService $session,
        private AuditLogger $audit,
        private TwoFactorService $twoFactor,
    ) {}

    public function register(RegisterRequest $request): JsonResponse
    {
        if (! PlatformSetting::get('allow_registrations', true)) {
            return response()->json(['success' => false, 'message' => 'New registrations are temporarily closed.'], 403);
        }

        $data = $request->validated();

        $user = DB::transaction(function () use ($data) {
            $user = User::query()->create([
                'name' => $data['name'],
                'email' => $data['email'],
                'password' => $data['password'],
            ]);

            $company = $this->companies->create($user, [
                'name' => $data['company_name'],
                'currency' => $data['currency'],
                'country' => $data['country'] ?? null,
                'industry' => $data['industry'] ?? null,
                'email' => $data['email'],
            ]);

            // The selected pricing plan starts as a trial; billing is handled by the platform team.
            if (! empty($data['plan'])) {
                $sub = $company->subscription()->first();
                $plan = Plan::query()->where('slug', $data['plan'])->where('is_active', true)->where('is_public', true)->first();
                if ($sub && $plan) {
                    $sub->forceFill(['plan_id' => $plan->id, 'amount' => $plan->price_monthly, 'currency' => $plan->currency])->save();
                }
            }

            return $user;
        });

        event(new Registered($user));
        $this->audit->log('auth.registered', $user, [], ['email' => $user->email], null, $user->current_company_id, $user->id);

        $token = $user->createToken($request->userAgent() ? Str::limit($request->userAgent(), 90, '') : 'web')->plainTextToken;

        return $this->created([
            'token' => $token,
            'session' => $this->session->payload($user->fresh()),
        ], 'Account created. Please verify your email address.');
    }

    public function login(LoginRequest $request): JsonResponse
    {
        $user = User::query()->where('email', $request->input('email'))->first();

        if (! $user || ! Hash::check($request->input('password'), $user->password)) {
            $this->audit->log('auth.failed', null, [], ['email' => $request->input('email')], null, null, $user?->id);
            throw ValidationException::withMessages(['email' => ['These credentials do not match our records.']]);
        }

        if (! $user->is_active) {
            throw ValidationException::withMessages(['email' => ['Your account has been deactivated. Please contact support.']]);
        }

        if (Hash::needsRehash($user->password)) {
            $user->forceFill(['password' => $request->input('password')])->save();
        }

        $device = $request->input('device_name') ?: Str::limit((string) $request->userAgent(), 90, '') ?: 'web';

        // Second step required: no token until the authenticator or recovery code is checked.
        if ($user->hasTwoFactorEnabled()) {
            return $this->ok([
                'two_factor_required' => true,
                'challenge' => $this->twoFactor->challengeFor($user, $request->boolean('remember'), $device),
            ], 'Enter the code from your authenticator app.');
        }

        return $this->issueToken($request, $user, $request->boolean('remember'), $device);
    }

    public function twoFactorChallenge(Request $request): JsonResponse
    {
        $data = $request->validate([
            'challenge' => ['required', 'string', 'max:2000'],
            'code' => ['nullable', 'required_without:recovery_code', 'string', 'max:10'],
            'recovery_code' => ['nullable', 'string', 'max:32'],
        ]);
        $resolved = $this->twoFactor->resolveChallenge($data['challenge']);
        $user = $resolved['user'];

        if (! $this->twoFactor->verifyLogin($user, $data['code'] ?? null, $data['recovery_code'] ?? null)) {
            $this->audit->log('auth.two_factor_failed', $user, [], [], null, null, $user->id);
            throw ValidationException::withMessages([isset($data['code']) ? 'code' : 'recovery_code' => ['That code isn’t right, or it has already been used.']]);
        }

        return $this->issueToken($request, $user, $resolved['remember'], $resolved['device'] ?: 'web');
    }

    private function issueToken(Request $request, User $user, bool $remember, string $device): JsonResponse
    {
        $user->forceFill(['last_login_at' => now(), 'last_login_ip' => $request->ip()])->saveQuietly();

        $expiry = $remember ? now()->addDays(30) : null;
        $token = $user->createToken($device, ['*'], $expiry)->plainTextToken;

        $this->audit->log('auth.login', $user, [], ['two_factor' => $user->hasTwoFactorEnabled()], null, $user->current_company_id, $user->id);

        return $this->ok([
            'token' => $token,
            'session' => $this->session->payload($user),
        ], 'Signed in successfully.');
    }

    public function logout(Request $request): JsonResponse
    {
        $request->user()->currentAccessToken()?->delete();

        return $this->message('Signed out.');
    }

    public function logoutAll(Request $request): JsonResponse
    {
        $request->user()->tokens()->delete();
        $this->audit->log('auth.logout_all', $request->user());

        return $this->message('Signed out from all devices.');
    }

    public function me(Request $request): JsonResponse
    {
        return $this->ok($this->session->payload($request->user()));
    }

    public function forgotPassword(ForgotPasswordRequest $request): JsonResponse
    {
        Password::sendResetLink(['email' => strtolower($request->input('email'))]);

        // Same response whether or not the address exists (prevents account enumeration).
        return $this->message('If an account exists for that email, a password reset link has been sent.');
    }

    public function resetPassword(ResetPasswordRequest $request): JsonResponse
    {
        $status = Password::reset(
            $request->only('email', 'password', 'password_confirmation', 'token'),
            function (User $user, string $password) {
                $user->forceFill(['password' => $password, 'remember_token' => Str::random(60)])->save();
                $user->tokens()->delete();
                event(new PasswordReset($user));
                $this->audit->log('auth.password_reset', $user, [], [], null, null, $user->id);
            }
        );

        if ($status !== Password::PASSWORD_RESET) {
            throw ValidationException::withMessages(['email' => [__($status)]]);
        }

        return $this->message('Your password has been reset. You can now sign in.');
    }

    public function verifyEmail(Request $request, int $id, string $hash): JsonResponse
    {
        $user = User::query()->findOrFail($id);

        if (! hash_equals(sha1($user->getEmailForVerification()), $hash)) {
            return response()->json(['success' => false, 'message' => 'Invalid verification link.'], 403);
        }

        if (! $user->hasVerifiedEmail()) {
            $user->markEmailAsVerified();
            event(new Verified($user));
        }

        return $this->message('Email verified successfully.');
    }

    public function resendVerification(Request $request): JsonResponse
    {
        if ($request->user()->hasVerifiedEmail()) {
            return $this->message('Email already verified.');
        }

        $request->user()->sendEmailVerificationNotification();

        return $this->message('Verification link sent.');
    }
}
