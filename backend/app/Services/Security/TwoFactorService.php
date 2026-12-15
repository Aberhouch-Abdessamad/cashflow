<?php

namespace App\Services\Security;

use App\Models\User;
use App\Services\AuditLogger;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * Two-factor authentication with an authenticator app (TOTP) and one-time recovery codes.
 *
 * Setup is two-step: a pending secret is stored, and 2FA turns on only after the user
 * proves their app works by entering a code. Recovery codes are shown once and stored
 * as hashes. Sign-in with 2FA returns a short-lived, encrypted challenge instead of a token.
 */
class TwoFactorService
{
    public const RECOVERY_CODES = 10;
    public const CHALLENGE_TTL = 300; // seconds

    public function __construct(private AuditLogger $audit) {}

    /** @return array{secret:string, otpauth_url:string} */
    public function begin(User $user): array
    {
        if ($user->hasTwoFactorEnabled()) {
            throw ValidationException::withMessages(['two_factor' => ['Two-factor authentication is already on. Turn it off first to set up a new device.']]);
        }
        $secret = Totp::generateSecret();
        $user->forceFill(['two_factor_secret' => $secret, 'two_factor_confirmed_at' => null, 'two_factor_recovery_codes' => null])->save();

        return ['secret' => $secret, 'otpauth_url' => Totp::uri($secret, $user->email, config('app.name', 'FLOWCASH'))];
    }

    /** @return array<int,string> plaintext recovery codes, shown once */
    public function confirm(User $user, string $code): array
    {
        return DB::transaction(function () use ($user, $code) {
            $locked = User::query()->whereKey($user->id)->lockForUpdate()->firstOrFail();
            if (! $locked->two_factor_secret || $locked->hasTwoFactorEnabled()) {
                throw ValidationException::withMessages(['code' => ['Start two-factor setup first.']]);
            }
            $step = Totp::verify($locked->two_factor_secret, $code);
            if ($step === null) {
                throw ValidationException::withMessages(['code' => ['That code isn’t right. Check the time on your phone and try the newest code.']]);
            }
            $codes = $this->freshCodes();
            $locked->forceFill([
                'two_factor_confirmed_at' => now(),
                'two_factor_last_step' => $step,
                'two_factor_recovery_codes' => json_encode(array_map(fn ($c) => Hash::make($c), $codes)),
            ])->save();
            $this->audit->log('auth.two_factor_enabled', $locked, [], [], 'Turned on two-factor authentication', null, $locked->id);
            $user->setRawAttributes($locked->getAttributes(), true);

            return $codes;
        });
    }

    public function disable(User $user): void
    {
        $user->forceFill(['two_factor_secret' => null, 'two_factor_recovery_codes' => null, 'two_factor_confirmed_at' => null, 'two_factor_last_step' => null])->save();
        $this->audit->log('auth.two_factor_disabled', $user, [], [], 'Turned off two-factor authentication', null, $user->id);
    }

    /** @return array<int,string> */
    public function regenerateRecoveryCodes(User $user): array
    {
        if (! $user->hasTwoFactorEnabled()) {
            throw ValidationException::withMessages(['two_factor' => ['Two-factor authentication is off.']]);
        }
        $codes = $this->freshCodes();
        $user->forceFill(['two_factor_recovery_codes' => json_encode(array_map(fn ($c) => Hash::make($c), $codes))])->save();
        $this->audit->log('auth.recovery_codes_regenerated', $user, [], [], null, null, $user->id);

        return $codes;
    }

    public function remainingRecoveryCodes(User $user): int
    {
        return count(json_decode((string) $user->two_factor_recovery_codes, true) ?: []);
    }

    /** Encrypted, expiring proof that the password step succeeded. */
    public function challengeFor(User $user, bool $remember, ?string $device): string
    {
        return Crypt::encryptString(json_encode([
            'uid' => $user->id,
            'exp' => now()->addSeconds(self::CHALLENGE_TTL)->getTimestamp(),
            'remember' => $remember,
            'device' => $device,
            'nonce' => Str::random(16),
        ]));
    }

    /** @return array{user: User, remember: bool, device: ?string} */
    public function resolveChallenge(string $challenge): array
    {
        try {
            $data = json_decode(Crypt::decryptString($challenge), true, flags: JSON_THROW_ON_ERROR);
        } catch (\Throwable) {
            throw ValidationException::withMessages(['code' => ['This sign-in attempt has expired. Sign in again.']]);
        }
        if (($data['exp'] ?? 0) < now()->getTimestamp()) {
            throw ValidationException::withMessages(['code' => ['This sign-in attempt has expired. Sign in again.']]);
        }
        $user = User::query()->find($data['uid'] ?? 0);
        if (! $user || ! $user->is_active || ! $user->hasTwoFactorEnabled()) {
            throw ValidationException::withMessages(['code' => ['This sign-in attempt is no longer valid. Sign in again.']]);
        }

        return ['user' => $user, 'remember' => (bool) ($data['remember'] ?? false), 'device' => $data['device'] ?? null];
    }

    /** Accepts a current TOTP code (once) or an unused recovery code (consumed). */
    public function verifyLogin(User $user, ?string $code, ?string $recoveryCode): bool
    {
        return DB::transaction(function () use ($user, $code, $recoveryCode) {
            $locked = User::query()->whereKey($user->id)->lockForUpdate()->firstOrFail();

            if ($code) {
                $step = Totp::verify($locked->two_factor_secret, $code);
                if ($step === null || ($locked->two_factor_last_step !== null && $step <= (int) $locked->two_factor_last_step)) {
                    return false;
                }
                $locked->forceFill(['two_factor_last_step' => $step])->save();

                return true;
            }

            if ($recoveryCode) {
                $hashes = json_decode((string) $locked->two_factor_recovery_codes, true) ?: [];
                $needle = strtoupper(trim($recoveryCode));
                foreach ($hashes as $i => $hash) {
                    if (Hash::check($needle, $hash)) {
                        unset($hashes[$i]);
                        $locked->forceFill(['two_factor_recovery_codes' => json_encode(array_values($hashes))])->save();
                        $this->audit->log('auth.recovery_code_used', $locked, [], ['remaining' => count($hashes)], null, null, $locked->id);

                        return true;
                    }
                }
            }

            return false;
        });
    }

    /** @return array<int,string> */
    private function freshCodes(): array
    {
        return array_map(fn () => strtoupper(Str::random(5).'-'.Str::random(5)), range(1, self::RECOVERY_CODES));
    }
}
