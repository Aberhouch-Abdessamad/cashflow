<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Services\Security\TwoFactorService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\ValidationException;

/** The signed-in user's own two-factor settings. Changes that weaken security need the password. */
class TwoFactorController extends Controller
{
    public function __construct(private TwoFactorService $twoFactor) {}

    public function show(Request $request): JsonResponse
    {
        $user = $request->user();

        return $this->ok([
            'enabled' => $user->hasTwoFactorEnabled(),
            'confirmed_at' => $user->two_factor_confirmed_at?->toIso8601String(),
            'pending' => ! $user->hasTwoFactorEnabled() && ! empty($user->two_factor_secret),
            'recovery_codes_remaining' => $user->hasTwoFactorEnabled() ? $this->twoFactor->remainingRecoveryCodes($user) : 0,
        ]);
    }

    public function begin(Request $request): JsonResponse
    {
        $this->checkPassword($request);

        return $this->ok($this->twoFactor->begin($request->user()), 'Scan the code with your authenticator app, then enter the 6-digit code it shows.');
    }

    public function confirm(Request $request): JsonResponse
    {
        $data = $request->validate(['code' => ['required', 'string', 'max:10']]);
        $codes = $this->twoFactor->confirm($request->user(), $data['code']);

        return $this->ok(['recovery_codes' => $codes], 'Two-factor authentication is on. Save your recovery codes somewhere safe.');
    }

    public function disable(Request $request): JsonResponse
    {
        $this->checkPassword($request);
        $this->twoFactor->disable($request->user());

        return $this->message('Two-factor authentication is off.');
    }

    public function recoveryCodes(Request $request): JsonResponse
    {
        $this->checkPassword($request);

        return $this->ok(['recovery_codes' => $this->twoFactor->regenerateRecoveryCodes($request->user())], 'New recovery codes created. The old ones no longer work.');
    }

    private function checkPassword(Request $request): void
    {
        $data = $request->validate(['password' => ['required', 'string']]);
        if (! Hash::check($data['password'], $request->user()->password)) {
            throw ValidationException::withMessages(['password' => ['The password is incorrect.']]);
        }
    }
}
