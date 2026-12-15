<?php

namespace App\Http\Requests\Auth;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Rules\Password;

class RegisterRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'name' => ['required', 'string', 'max:120'],
            'email' => ['required', 'string', 'email:rfc', 'max:190', 'unique:users,email'],
            'password' => ['required', 'confirmed', Password::defaults()],
            'company_name' => ['required', 'string', 'max:150'],
            'currency' => ['required', 'string', 'size:3', Rule::in(config('flowcash.currencies'))],
            'country' => ['nullable', 'string', 'size:2'],
            'industry' => ['nullable', 'string', 'max:100'],
            'plan' => ['nullable', 'string', 'exists:plans,slug'],
            'terms' => ['accepted'],
        ];
    }

    protected function prepareForValidation(): void
    {
        $this->merge([
            'email' => strtolower(trim((string) $this->input('email'))),
            'currency' => strtoupper((string) $this->input('currency', 'USD')),
            'country' => $this->input('country') ? strtoupper((string) $this->input('country')) : null,
        ]);
    }
}
