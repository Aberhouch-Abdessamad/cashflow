<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Resources\UserResource;
use App\Models\User;
use App\Services\AuditLogger;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Rules\Password;
use Illuminate\Validation\ValidationException;

class ProfileController extends Controller
{
    public function __construct(private AuditLogger $audit) {}

    public function update(Request $request): JsonResponse
    {
        $user = $request->user();
        $data = $request->validate([
            'name' => ['sometimes', 'required', 'string', 'max:120'],
            'email' => ['sometimes', 'required', 'email', 'max:190', Rule::unique('users')->ignore($user->id)],
            'phone' => ['nullable', 'string', 'max:40'],
            'locale' => ['sometimes', 'string', 'max:10'],
            'timezone' => ['sometimes', 'timezone:all'],
            'theme' => ['sometimes', Rule::in(['light', 'dark', 'system'])],
        ]);

        $emailChanged = isset($data['email']) && strtolower($data['email']) !== $user->email;
        if ($emailChanged) {
            $data['email'] = strtolower($data['email']);
        }

        $original = $user->getOriginal();
        $user->fill($data);
        if ($emailChanged) {
            $user->email_verified_at = null;
        }
        $user->save();

        if ($emailChanged) {
            $user->sendEmailVerificationNotification();
        }
        $this->audit->changes('profile.updated', $user, $original);

        return $this->ok(new UserResource($user), $emailChanged ? 'Profile saved. Please verify your new email address.' : 'Profile saved.');
    }

    public function password(Request $request): JsonResponse
    {
        $data = $request->validate([
            'current_password' => ['required', 'string'],
            'password' => ['required', 'confirmed', Password::defaults()],
        ]);

        $user = $request->user();
        if (! Hash::check($data['current_password'], $user->password)) {
            throw ValidationException::withMessages(['current_password' => ['The current password is incorrect.']]);
        }

        $user->forceFill(['password' => $data['password']])->save();
        // Sign out every other device.
        $user->tokens()->where('id', '!=', $user->currentAccessToken()?->id)->delete();
        $this->audit->log('profile.password_changed', $user);

        return $this->message('Password updated. Other sessions were signed out.');
    }

    public function avatar(Request $request): JsonResponse
    {
        $request->validate(['avatar' => ['required', 'image', 'mimes:png,jpg,jpeg,webp', 'max:2048', 'dimensions:max_width=2000,max_height=2000']]);
        $user = $request->user();
        $disk = config('flowcash.uploads.disk');

        if ($user->avatar_path) {
            Storage::disk($disk)->delete($user->avatar_path);
        }
        $path = $request->file('avatar')->storeAs('avatars', $user->id.'-'.Str::random(8).'.'.$request->file('avatar')->guessExtension(), ['disk' => $disk]);
        $user->forceFill(['avatar_path' => $path])->save();

        return $this->ok(new UserResource($user), 'Avatar updated.');
    }

    public function showAvatar(int $id)
    {
        $user = User::query()->whereNotNull('avatar_path')->findOrFail($id);
        $disk = Storage::disk(config('flowcash.uploads.disk'));
        abort_unless($disk->exists($user->avatar_path), 404);

        return $disk->response($user->avatar_path, null, ['Cache-Control' => 'public, max-age=86400']);
    }

    public function sessions(Request $request): JsonResponse
    {
        $current = $request->user()->currentAccessToken()?->id;

        return $this->ok($request->user()->tokens()->latest('last_used_at')->get()->map(fn ($t) => [
            'id' => $t->id,
            'name' => $t->name,
            'last_used_at' => $t->last_used_at?->toIso8601String(),
            'created_at' => $t->created_at->toIso8601String(),
            'expires_at' => $t->expires_at?->toIso8601String(),
            'current' => $t->id === $current,
        ]));
    }

    public function revokeSession(Request $request, int $id): JsonResponse
    {
        $request->user()->tokens()->whereKey($id)->delete();

        return $this->message('Session revoked.');
    }
}
