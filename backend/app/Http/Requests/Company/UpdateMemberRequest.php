<?php

namespace App\Http\Requests\Company;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class UpdateMemberRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user()->can('members.manage');
    }

    public function rules(): array
    {
        return [
            'role' => ['sometimes', Rule::in(array_diff(array_keys(config('flowcash.roles')), ['owner']))],
            'department_id' => ['nullable', 'integer', Rule::exists('departments', 'id')->where('company_id', current_company()?->id)],
            'job_title' => ['nullable', 'string', 'max:120'],
            'status' => ['sometimes', Rule::in(['active', 'disabled'])],
        ];
    }
}
