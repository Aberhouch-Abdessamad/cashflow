<?php

namespace App\Services;

use App\Models\Company;
use Illuminate\Support\Facades\DB;

/**
 * Gap-free, race-safe sequential numbers per company (invoices, expenses).
 * The company row is locked while the counter is incremented.
 */
class DocumentNumberService
{
    public function nextInvoiceNumber(int $companyId): string
    {
        return $this->next($companyId, 'next_invoice_number', 'invoice_prefix');
    }

    public function nextExpenseReference(int $companyId): string
    {
        return $this->next($companyId, 'next_expense_number', 'expense_prefix');
    }

    private function next(int $companyId, string $counter, string $prefixColumn): string
    {
        return DB::transaction(function () use ($companyId, $counter, $prefixColumn) {
            $company = Company::query()->whereKey($companyId)->lockForUpdate()->firstOrFail();
            $number = (int) $company->{$counter};
            $company->forceFill([$counter => $number + 1])->saveQuietly();

            return $company->{$prefixColumn}.str_pad((string) $number, 5, '0', STR_PAD_LEFT);
        });
    }
}
