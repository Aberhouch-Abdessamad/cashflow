<?php

namespace App\Http\Requests\Company;

use Illuminate\Foundation\Http\FormRequest;

class UpdateCompanyRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user()->can('company.manage');
    }

    public function rules(): array
    {
        return [
            'name' => ['sometimes', 'required', 'string', 'max:150'],
            'email' => ['nullable', 'email', 'max:190'],
            'phone' => ['nullable', 'string', 'max:40'],
            'website' => ['nullable', 'url', 'max:190'],
            'address' => ['nullable', 'string', 'max:255'],
            'city' => ['nullable', 'string', 'max:120'],
            'country' => ['nullable', 'string', 'size:2'],
            'tax_number' => ['nullable', 'string', 'max:64'],
            'industry' => ['nullable', 'string', 'max:100'],
            'fiscal_year_start' => ['sometimes', 'integer', 'between:1,12'],
            'invoice_prefix' => ['sometimes', 'string', 'max:12', 'regex:/^[A-Za-z0-9\-\/_]*$/'],
            'expense_prefix' => ['sometimes', 'string', 'max:12', 'regex:/^[A-Za-z0-9\-\/_]*$/'],
            'default_payment_terms' => ['sometimes', 'integer', 'between:0,365'],
            'default_tax_rate' => ['sometimes', 'numeric', 'between:0,100', 'decimal:0,2'],
            'invoice_notes' => ['nullable', 'string', 'max:2000'],
            'invoice_terms' => ['nullable', 'string', 'max:4000'],
            // Base currency is fixed after creation to keep historical figures consistent.
        ];
    }
}
