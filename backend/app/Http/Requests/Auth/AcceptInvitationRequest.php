<?php

namespace App\Http\Requests\Auth;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rules\Password;

class AcceptInvitationRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'token' => ['required', 'string', 'size:64'],
            // Required only when the invitee has no account yet (checked in the controller).
            'name' => ['nullable', 'string', 'max:120'],
            'password' => ['nullable', 'confirmed', Password::defaults()],
        ];
    }
}
