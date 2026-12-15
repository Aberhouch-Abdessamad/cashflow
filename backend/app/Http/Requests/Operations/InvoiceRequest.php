<?php

namespace App\Http\Requests\Operations;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

/**
 * Only quantities, prices and rates are accepted — all totals are computed server-side.
 */
class InvoiceRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user()->can('invoices.manage');
    }

    public function rules(): array
    {
        $companyId = current_company()?->id;

        return [
            'customer_id' => ['required', 'integer', Rule::exists('customers', 'id')->where('company_id', $companyId)->whereNull('deleted_at')],
            'issue_date' => ['required', 'date'],
            'due_date' => ['required', 'date', 'after_or_equal:issue_date'],
            'reference' => ['nullable', 'string', 'max:100'],
            'discount_type' => ['nullable', Rule::in(['percent', 'fixed'])],
            'discount_value' => ['nullable', 'numeric', 'decimal:0,2', 'gte:0', 'max:9999999999999.99', Rule::when($this->input('discount_type') === 'percent', ['lte:100'])],
            'notes' => ['nullable', 'string', 'max:2000'],
            'terms' => ['nullable', 'string', 'max:4000'],
            'items' => ['required', 'array', 'min:1', 'max:200'],
            'items.*.description' => ['required', 'string', 'max:255'],
            'items.*.quantity' => ['required', 'numeric', 'decimal:0,3', 'gt:0', 'max:999999999'],
            'items.*.unit_price' => ['required', 'numeric', 'decimal:0,2', 'gte:0', 'max:9999999999999.99'],
            'items.*.discount_rate' => ['nullable', 'numeric', 'decimal:0,2', 'between:0,100'],
            'items.*.tax_rate' => ['nullable', 'numeric', 'decimal:0,2', 'between:0,100'],
        ];
    }

    /** Drop any client-supplied totals defensively. */
    public function validated($key = null, $default = null)
    {
        $data = parent::validated($key, $default);
        if (is_array($data)) {
            unset($data['subtotal'], $data['total'], $data['tax_total'], $data['discount_total'], $data['amount_paid'], $data['balance_due']);
        }

        return $data;
    }
}
