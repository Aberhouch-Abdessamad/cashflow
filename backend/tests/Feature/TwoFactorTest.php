<?php

namespace Tests\Feature;

use App\Models\User;
use App\Services\Security\Totp;
use Tests\TestCase;

class TwoFactorTest extends TestCase
{
    private function enable(User $user): array
    {
        $secret = $this->actingAs($user, 'sanctum')->postJson('/api/v1/profile/two-factor', ['password' => 'Password123'])->assertOk()->json('data.secret');
        $codes = $this->actingAs($user, 'sanctum')->postJson('/api/v1/profile/two-factor/confirm', [
            'code' => Totp::code($secret, intdiv(time(), 30)),
        ])->assertOk()->json('data.recovery_codes');

        return [$secret, $codes];
    }

    public function test_setup_requires_password_and_a_valid_code(): void
    {
        $user = User::factory()->create();
        $this->actingAs($user, 'sanctum')->postJson('/api/v1/profile/two-factor', ['password' => 'wrong'])->assertStatus(422);
        $this->actingAs($user, 'sanctum')->postJson('/api/v1/profile/two-factor', ['password' => 'Password123'])->assertOk();
        $this->actingAs($user, 'sanctum')->postJson('/api/v1/profile/two-factor/confirm', ['code' => '000000'])->assertStatus(422);
        $this->assertFalse($user->fresh()->hasTwoFactorEnabled());
    }

    public function test_login_requires_second_step_and_codes_cannot_be_replayed(): void
    {
        $user = User::factory()->create();
        [$secret, $codes] = $this->enable($user);
        $this->assertCount(10, $codes);

        $res = $this->postJson('/api/v1/auth/login', ['email' => $user->email, 'password' => 'Password123'])->assertOk();
        $this->assertTrue($res->json('data.two_factor_required'));
        $this->assertNull($res->json('data.token'));
        $challenge = $res->json('data.challenge');

        $this->postJson('/api/v1/auth/two-factor-challenge', ['challenge' => $challenge, 'code' => '123456'])->assertStatus(422);

        // The code used during setup was for this time-step; use the next step to sign in.
        $code = Totp::code($secret, intdiv(time(), 30) + 1);
        $this->postJson('/api/v1/auth/two-factor-challenge', ['challenge' => $challenge, 'code' => $code])->assertOk()->assertJsonStructure(['data' => ['token']]);
        $this->postJson('/api/v1/auth/two-factor-challenge', ['challenge' => $challenge, 'code' => $code])->assertStatus(422);
    }

    public function test_recovery_code_works_once(): void
    {
        $user = User::factory()->create();
        [, $codes] = $this->enable($user);
        $challenge = $this->postJson('/api/v1/auth/login', ['email' => $user->email, 'password' => 'Password123'])->json('data.challenge');

        $this->postJson('/api/v1/auth/two-factor-challenge', ['challenge' => $challenge, 'recovery_code' => strtolower($codes[0])])->assertOk();
        $this->postJson('/api/v1/auth/two-factor-challenge', ['challenge' => $challenge, 'recovery_code' => $codes[0]])->assertStatus(422);
    }

    public function test_tampered_challenge_is_rejected_and_secrets_never_leak(): void
    {
        $user = User::factory()->create();
        $this->enable($user);
        $this->postJson('/api/v1/auth/two-factor-challenge', ['challenge' => 'not-a-real-challenge', 'code' => '123456'])->assertStatus(422);

        $me = $this->actingAs($user->fresh(), 'sanctum')->getJson('/api/v1/auth/me')->assertOk()->json();
        $json = json_encode($me);
        $this->assertStringNotContainsString('two_factor_secret', $json);
        $this->assertStringNotContainsString('two_factor_recovery_codes', $json);
    }
}
