<?php

namespace App\Http\Requests\Finance;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class CategoryRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user()->can('categories.manage');
    }

    public function rules(): array
    {
        $companyId = current_company()?->id;
        $category = $this->route('category');
        $type = $this->input('type', $category?->type);

        return [
            'name' => ['required', 'string', 'max:100', Rule::unique('categories')->where('company_id', $companyId)->where('type', $type)->ignore($category)],
            'type' => [$category ? 'sometimes' : 'required', Rule::in(['income', 'expense'])],
            'color' => ['nullable', 'string', 'regex:/^#[0-9A-Fa-f]{6}$/'],
            'parent_id' => ['nullable', 'integer', Rule::exists('categories', 'id')->where('company_id', $companyId)->where('type', $type)],
            'is_active' => ['boolean'],
        ];
    }
}
