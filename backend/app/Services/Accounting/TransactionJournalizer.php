<?php

namespace App\Services\Accounting;

use App\Models\Category;
use App\Models\Company;
use App\Models\FinancialAccount;
use App\Models\JournalEntry;
use App\Models\Transaction;
use App\Support\Money;

/**
 * Mirrors operational ledger postings into balanced journal entries (cash basis).
 *
 *   income      Dr bank                Cr revenue (category) [+ Cr sales tax]
 *   expense     Dr expense (category)  [+ Dr sales tax]       Cr bank
 *   transfer    in:  Dr bank  Cr transfers in transit;  out: Dr transfers in transit  Cr bank
 *   adjustment  in:  Dr bank  Cr balance adjustments;   out: Dr balance adjustments   Cr bank
 *   reversal    mirror image of the original transaction's journal
 *
 * Runs inside LedgerService's database transaction, so a failure here (e.g. a closed
 * period) rolls back the operational posting too. The unique (source_type, source_id)
 * index makes it idempotent: a transaction is journalised at most once.
 */
class TransactionJournalizer
{
    /** @var array<int,bool> */
    private array $enabled = [];

    public function __construct(
        private ChartOfAccountsService $chart,
        private JournalService $journals,
        private PeriodService $periods,
    ) {}

    public function enabledFor(int $companyId): bool
    {
        return $this->enabled[$companyId] ??= (bool) Company::query()->whereKey($companyId)->value('accounting_enabled');
    }

    /** Forget the cached flag (after enabling accounting in the same request). */
    public function forget(int $companyId): void
    {
        unset($this->enabled[$companyId]);
    }

    public function journalize(Transaction $tx): ?JournalEntry
    {
        if (! $this->enabledFor($tx->company_id)) {
            return null;
        }

        $existing = JournalEntry::query()->forCompany($tx->company_id)
            ->where('source_type', $tx->getMorphClass())->where('source_id', $tx->id)->first();
        if ($existing) {
            return $existing;
        }

        $company = Company::query()->findOrFail($tx->company_id);
        $date = $tx->date instanceof \DateTimeInterface ? $tx->date->format('Y-m-d') : (string) $tx->date;
        $this->periods->assertOpen($tx->company_id, $date);

        if ($tx->type === Transaction::TYPE_REVERSAL && $tx->reversal_of_id) {
            return $this->reverseOriginal($tx);
        }

        $fa = FinancialAccount::query()->withoutGlobalScopes()->findOrFail($tx->financial_account_id);
        $bank = $this->chart->forFinancialAccount($fa)->id;
        $amount = Money::round($tx->amount);
        $tax = Money::round($tx->tax_amount ?? '0');
        if ($tax->isGreaterThanOrEqualTo($amount)) {
            $tax = Money::zero();
        }
        $net = $amount->minus($tax);
        $in = $tx->direction === Transaction::IN;

        $contra = match ($tx->type) {
            Transaction::TYPE_INCOME, Transaction::TYPE_EXPENSE => $this->categoryAccount($tx),
            Transaction::TYPE_TRANSFER => $this->chart->system($tx->company_id, 'clearing')->id,
            default => $this->chart->system($tx->company_id, 'adjustment')->id,
        };

        $desc = $tx->description ?: $tx->reference;
        $lines = [];
        if ($in) {
            $lines[] = ['ledger_account_id' => $bank, 'debit' => Money::str($amount), 'description' => $desc];
            $lines[] = ['ledger_account_id' => $contra, 'credit' => Money::str($tax->isPositive() ? $net : $amount), 'description' => $desc, 'department_id' => $tx->department_id];
            if ($tax->isPositive()) {
                $lines[] = ['ledger_account_id' => $this->chart->system($tx->company_id, 'tax')->id, 'credit' => Money::str($tax), 'description' => 'Tax on '.$tx->reference];
            }
        } else {
            $lines[] = ['ledger_account_id' => $contra, 'debit' => Money::str($tax->isPositive() ? $net : $amount), 'description' => $desc, 'department_id' => $tx->department_id];
            if ($tax->isPositive()) {
                $lines[] = ['ledger_account_id' => $this->chart->system($tx->company_id, 'tax')->id, 'debit' => Money::str($tax), 'description' => 'Tax on '.$tx->reference];
            }
            $lines[] = ['ledger_account_id' => $bank, 'credit' => Money::str($amount), 'description' => $desc];
        }

        $entry = $this->journals->createDraft($company, [
            'date' => $date,
            'currency' => $fa->currency,
            'memo' => $desc,
            'reference' => $tx->reference,
            'lines' => $lines,
        ], $tx->created_by, 'transaction', $tx);

        return $this->journals->post($entry, $tx->created_by);
    }

    /** Opening balance of a financial account against opening-balance equity. */
    public function openingBalance(FinancialAccount $fa): ?JournalEntry
    {
        $amount = Money::round($fa->opening_balance);
        if ($amount->isZero() || ! $this->enabledFor($fa->company_id)) {
            return null;
        }
        $existing = JournalEntry::query()->forCompany($fa->company_id)
            ->where('source_type', $fa->getMorphClass())->where('source_id', $fa->id)->first();
        if ($existing) {
            return $existing;
        }

        $company = Company::query()->findOrFail($fa->company_id);
        $bank = $this->chart->forFinancialAccount($fa)->id;
        $equity = $this->chart->system($fa->company_id, 'opening_balance')->id;
        $abs = Money::str($amount->abs());
        $positive = $amount->isPositive();
        $date = $fa->opening_date instanceof \DateTimeInterface ? $fa->opening_date->format('Y-m-d') : (string) $fa->opening_date;

        $entry = $this->journals->createDraft($company, [
            'date' => $date,
            'currency' => $fa->currency,
            'memo' => "Opening balance: {$fa->name}",
            'lines' => [
                ['ledger_account_id' => $bank, 'debit' => $positive ? $abs : '0', 'credit' => $positive ? '0' : $abs],
                ['ledger_account_id' => $equity, 'debit' => $positive ? '0' : $abs, 'credit' => $positive ? $abs : '0'],
            ],
        ], null, 'opening_balance', $fa);

        return $this->journals->post($entry, null);
    }

    private function reverseOriginal(Transaction $reversalTx): ?JournalEntry
    {
        $original = JournalEntry::query()->forCompany($reversalTx->company_id)
            ->where('source_type', $reversalTx->getMorphClass())->where('source_id', $reversalTx->reversal_of_id)->first();

        // The original predates accounting: journalise the reversal on its own terms.
        if (! $original) {
            $orig = Transaction::query()->withoutGlobalScopes()->find($reversalTx->reversal_of_id);
            if (! $orig) {
                return null;
            }
            $entry = $this->journalize($orig);
            $original = $entry;
        }
        if (! $original || $original->status !== JournalEntry::POSTED) {
            return $original;
        }

        $date = $reversalTx->date instanceof \DateTimeInterface ? $reversalTx->date->format('Y-m-d') : (string) $reversalTx->date;

        return $this->journals->reverse($original, $reversalTx->reversal_reason ?? ($reversalTx->description ?? 'Transaction reversed'), $reversalTx->created_by, $date, internal: true, source: $reversalTx);
    }

    private function categoryAccount(Transaction $tx): int
    {
        if ($tx->category_id) {
            $cat = Category::query()->withoutGlobalScopes()->find($tx->category_id);
            if ($cat) {
                return $this->chart->forCategory($cat)->id;
            }
        }

        return $this->chart->system($tx->company_id, $tx->type === Transaction::TYPE_INCOME ? 'default_revenue' : 'default_expense')->id;
    }
}
