<?php

namespace Tests\Feature;

use App\Models\Company;
use App\Models\User;
use App\Notifications\Auth\ResetPasswordNotification;
use App\Notifications\Auth\VerifyEmailNotification;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Password;
use Illuminate\Support\Facades\URL;
use Tests\TestCase;

class AuthTest extends TestCase
{
    public function test_registration_creates_user_company_owner_role_and_trial(): void
    {
        $res = $this->postJson('/api/v1/auth/register', [
            'name' => 'Jane Doe',
            'email' => 'Jane@Example.com',
            'password' => 'Secret123',
            'password_confirmation' => 'Secret123',
            'company_name' => 'Jane Co',
            'currency' => 'EUR',
            'terms' => true,
        ]);

        $res->assertCreated()
            ->assertJsonPath('success', true)
            ->assertJsonPath('data.session.user.email', 'jane@example.com')
            ->assertJsonPath('data.session.current_company.name', 'Jane Co')
            ->assertJsonPath('data.session.current_company.role', 'owner')
            ->assertJsonPath('data.session.current_company.currency', 'EUR')
            ->assertJsonPath('data.session.current_company.subscription.status', 'trialing');
        $this->assertNotEmpty($res->json('data.token'));

        $user = User::query()->where('email', 'jane@example.com')->first();
        Notification::assertSentTo($user, VerifyEmailNotification::class);
        $this->assertDatabaseHas('categories', ['company_id' => $user->current_company_id, 'name' => 'Sales']);
    }

    public function test_registration_validates_input(): void
    {
        $this->postJson('/api/v1/auth/register', ['email' => 'not-an-email', 'password' => 'x'])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['name', 'email', 'password', 'company_name', 'terms']);
    }

    public function test_login_and_logout(): void
    {
        [, $owner] = $this->createCompany();

        $this->postJson('/api/v1/auth/login', ['email' => $owner->email, 'password' => 'wrong'])->assertStatus(422);

        $token = $this->postJson('/api/v1/auth/login', ['email' => $owner->email, 'password' => 'Password123'])
            ->assertOk()->json('data.token');

        $this->withToken($token)->getJson('/api/v1/auth/me')->assertOk()->assertJsonPath('data.user.id', $owner->id);
        $this->withToken($token)->postJson('/api/v1/auth/logout')->assertOk();
        $this->assertDatabaseCount('personal_access_tokens', 0);
    }

    public function test_deactivated_user_cannot_login(): void
    {
        [, $owner] = $this->createCompany();
        $owner->forceFill(['is_active' => false])->save();

        $this->postJson('/api/v1/auth/login', ['email' => $owner->email, 'password' => 'Password123'])->assertStatus(422);
    }

    public function test_email_verification_with_signed_url(): void
    {
        $user = User::factory()->unverified()->create();
        $url = URL::temporarySignedRoute('verification.verify', now()->addHour(), ['id' => $user->id, 'hash' => sha1($user->email)]);

        $this->getJson($url)->assertOk();
        $this->assertNotNull($user->fresh()->email_verified_at);

        $tampered = URL::temporarySignedRoute('verification.verify', now()->addHour(), ['id' => $user->id, 'hash' => sha1('other@example.com')]);
        $this->getJson($tampered)->assertStatus(403);
    }

    public function test_password_reset_flow(): void
    {
        $user = User::factory()->create();

        $this->postJson('/api/v1/auth/forgot-password', ['email' => $user->email])->assertOk();
        $this->postJson('/api/v1/auth/forgot-password', ['email' => 'nobody@example.com'])->assertOk(); // no enumeration
        Notification::assertSentTo($user, ResetPasswordNotification::class);

        $token = Password::createToken($user);
        $this->postJson('/api/v1/auth/reset-password', [
            'token' => $token, 'email' => $user->email, 'password' => 'NewSecret123', 'password_confirmation' => 'NewSecret123',
        ])->assertOk();

        $this->postJson('/api/v1/auth/login', ['email' => $user->email, 'password' => 'NewSecret123'])->assertOk();
    }

    public function test_protected_routes_require_authentication(): void
    {
        $this->getJson('/api/v1/auth/me')->assertStatus(401);
        $this->getJson('/api/v1/dashboard')->assertStatus(401);
    }
}
