<?php

namespace App\Http\Requests\Company;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class DepartmentRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user()->can('company.manage');
    }

    public function rules(): array
    {
        $companyId = current_company()?->id;
        $id = $this->route('department')?->id;

        return [
            'name' => ['required', 'string', 'max:120', Rule::unique('departments')->where('company_id', $companyId)->ignore($id)],
            'code' => ['nullable', 'string', 'max:20'],
            'manager_id' => ['nullable', 'integer', Rule::exists('company_user', 'user_id')->where('company_id', $companyId)],
            'is_active' => ['boolean'],
        ];
    }
}
