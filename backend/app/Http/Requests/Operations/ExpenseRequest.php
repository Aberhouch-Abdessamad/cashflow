<?php

namespace App\Http\Requests\Operations;

use App\Http\Requests\Finance\MoneyRules;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class ExpenseRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user()->can('expenses.submit');
    }

    public function rules(): array
    {
        $companyId = current_company()?->id;
        $req = $this->isMethod('post') ? 'required' : 'sometimes';

        return [
            'title' => [$req, 'string', 'max:150'],
            'description' => ['nullable', 'string', 'max:2000'],
            'amount' => MoneyRules::positive($this->isMethod('post')),
            'tax_amount' => ['nullable', 'numeric', 'decimal:0,2', 'gte:0'],
            'expense_date' => [$req, 'date', 'before_or_equal:today'],
            'due_date' => ['nullable', 'date'],
            'supplier_id' => ['nullable', 'integer', Rule::exists('suppliers', 'id')->where('company_id', $companyId)],
            'category_id' => ['nullable', 'integer', Rule::exists('categories', 'id')->where('company_id', $companyId)->where('type', 'expense')],
            'department_id' => ['nullable', 'integer', Rule::exists('departments', 'id')->where('company_id', $companyId)],
            'vendor_invoice_number' => ['nullable', 'string', 'max:64'],
            'receipts' => ['nullable', 'array', 'max:5'],
            'receipts.*' => ['file', 'max:'.config('flowcash.uploads.max_kb'), 'mimes:pdf,jpg,jpeg,png,webp,heic'],
            'confirm_duplicate' => ['sometimes', 'boolean'],
        ];
    }
}
