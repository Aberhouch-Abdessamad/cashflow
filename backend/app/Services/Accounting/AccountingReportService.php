<?php

namespace App\Services\Accounting;

use App\Models\Company;
use App\Models\JournalEntry;
use App\Models\JournalLine;
use App\Models\LedgerAccount;
use App\Support\Money;
use Brick\Math\BigDecimal;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * Financial statements from posted journal lines (base currency only).
 *
 * Reversed entries stay in the ledger alongside their reversing entries, so both
 * count: they net to zero, and history is preserved. Entries in another currency
 * are excluded from the statements and counted in `excluded_foreign_entries`.
 */
class AccountingReportService
{
    private const COUNTED = [JournalEntry::POSTED, JournalEntry::REVERSED];

    public function trialBalance(Company $company, string $asOf): array
    {
        $sums = $this->sums($company, null, $asOf);
        $rows = [];
        $totalDr = Money::zero();
        $totalCr = Money::zero();

        foreach ($this->accounts($company) as $a) {
            $s = $sums->get($a->id);
            if (! $s) {
                continue;
            }
            $net = Money::of($s->debit)->minus(Money::of($s->credit));
            if ($net->isZero()) {
                continue;
            }
            $dr = $net->isPositive() ? $net : Money::zero();
            $cr = $net->isNegative() ? $net->abs() : Money::zero();
            $totalDr = $totalDr->plus($dr);
            $totalCr = $totalCr->plus($cr);
            $rows[] = $this->row($a) + ['debit' => Money::str($dr), 'credit' => Money::str($cr)];
        }

        return [
            'as_of' => $asOf,
            'currency' => $company->currency,
            'rows' => $rows,
            'totals' => ['debit' => Money::str($totalDr), 'credit' => Money::str($totalCr)],
            'balanced' => $totalDr->isEqualTo($totalCr),
            'excluded_foreign_entries' => $this->foreignCount($company, null, $asOf),
        ];
    }

    public function profitAndLoss(Company $company, string $from, string $to): array
    {
        $sums = $this->sums($company, $from, $to);
        $revenue = $this->section($company, $sums, LedgerAccount::REVENUE);
        $expense = $this->section($company, $sums, LedgerAccount::EXPENSE);
        $net = Money::of($revenue['total'])->minus(Money::of($expense['total']));

        return [
            'from' => $from,
            'to' => $to,
            'currency' => $company->currency,
            'revenue' => $revenue,
            'expenses' => $expense,
            'net_income' => Money::str($net),
            'excluded_foreign_entries' => $this->foreignCount($company, $from, $to),
        ];
    }

    public function balanceSheet(Company $company, string $asOf): array
    {
        $sums = $this->sums($company, null, $asOf);
        $assets = $this->section($company, $sums, LedgerAccount::ASSET);
        $liabilities = $this->section($company, $sums, LedgerAccount::LIABILITY);
        $equity = $this->section($company, $sums, LedgerAccount::EQUITY);

        // No closing entries are posted, so earnings to date are shown as their own equity line.
        $rev = $this->section($company, $sums, LedgerAccount::REVENUE);
        $exp = $this->section($company, $sums, LedgerAccount::EXPENSE);
        $earnings = Money::of($rev['total'])->minus(Money::of($exp['total']));
        $equityTotal = Money::of($equity['total'])->plus($earnings);
        $liabEq = Money::of($liabilities['total'])->plus($equityTotal);

        return [
            'as_of' => $asOf,
            'currency' => $company->currency,
            'assets' => $assets,
            'liabilities' => $liabilities,
            'equity' => $equity + ['earnings_to_date' => Money::str($earnings), 'total_with_earnings' => Money::str($equityTotal)],
            'total_liabilities_and_equity' => Money::str($liabEq),
            'balanced' => Money::of($assets['total'])->isEqualTo($liabEq),
            'excluded_foreign_entries' => $this->foreignCount($company, null, $asOf),
        ];
    }

    /** Lines of one account with a running balance on its normal side. */
    public function generalLedger(Company $company, LedgerAccount $account, string $from, string $to, int $limit = 1000): array
    {
        $sign = fn (BigDecimal $dr, BigDecimal $cr) => $account->isDebitNormal() ? $dr->minus($cr) : $cr->minus($dr);

        $before = $this->baseLines($company)->where('journal_lines.ledger_account_id', $account->id)
            ->whereDate('journal_entries.date', '<', $from)
            ->selectRaw('COALESCE(SUM(journal_lines.debit),0) as debit, COALESCE(SUM(journal_lines.credit),0) as credit')->first();
        $opening = $sign(Money::of((string) $before->debit), Money::of((string) $before->credit));

        $lines = $this->baseLines($company)->where('journal_lines.ledger_account_id', $account->id)
            ->whereBetween('journal_entries.date', [$from, $to])
            ->orderBy('journal_entries.date')->orderBy('journal_entries.id')->orderBy('journal_lines.line_no')
            ->limit($limit + 1)
            ->get(['journal_lines.debit', 'journal_lines.credit', 'journal_lines.description', 'journal_entries.id as entry_id',
                'journal_entries.uuid as entry_uuid', 'journal_entries.number', 'journal_entries.date', 'journal_entries.memo', 'journal_entries.status', 'journal_entries.origin']);

        $truncated = $lines->count() > $limit;
        $running = $opening;
        $rows = [];
        foreach ($lines->take($limit) as $l) {
            $dr = Money::of((string) $l->debit);
            $cr = Money::of((string) $l->credit);
            $running = $running->plus($sign($dr, $cr));
            $rows[] = [
                'entry_id' => $l->entry_id,
                'number' => $l->number,
                'date' => substr((string) $l->date, 0, 10),
                'memo' => $l->memo,
                'description' => $l->description,
                'status' => $l->status,
                'origin' => $l->origin,
                'debit' => Money::str($dr),
                'credit' => Money::str($cr),
                'balance' => Money::str($running),
            ];
        }

        return [
            'account' => $this->row($account),
            'from' => $from,
            'to' => $to,
            'currency' => $company->currency,
            'opening_balance' => Money::str($opening),
            'closing_balance' => Money::str($running),
            'lines' => $rows,
            'truncated' => $truncated,
        ];
    }

    /** Balance of every account (normal side), used by the chart-of-accounts screen. */
    public function balances(Company $company): Collection
    {
        $sums = $this->sums($company, null, now()->toDateString());

        return $this->accounts($company)->mapWithKeys(function (LedgerAccount $a) use ($sums) {
            $s = $sums->get($a->id);
            $dr = Money::of($s->debit ?? '0');
            $cr = Money::of($s->credit ?? '0');

            return [$a->id => Money::str($a->isDebitNormal() ? $dr->minus($cr) : $cr->minus($dr))];
        });
    }

    private function section(Company $company, Collection $sums, string $type): array
    {
        $rows = [];
        $total = Money::zero();
        foreach ($this->accounts($company)->where('type', $type) as $a) {
            $s = $sums->get($a->id);
            if (! $s) {
                continue;
            }
            $dr = Money::of((string) $s->debit);
            $cr = Money::of((string) $s->credit);
            $bal = $a->isDebitNormal() ? $dr->minus($cr) : $cr->minus($dr);
            if ($bal->isZero()) {
                continue;
            }
            $total = $total->plus($bal);
            $rows[] = $this->row($a) + ['amount' => Money::str($bal)];
        }

        return ['rows' => $rows, 'total' => Money::str($total)];
    }

    /** @return Collection<int, object{debit:string, credit:string}> keyed by ledger account id */
    private function sums(Company $company, ?string $from, ?string $to): Collection
    {
        return $this->baseLines($company)
            ->when($from, fn ($q) => $q->whereDate('journal_entries.date', '>=', $from))
            ->when($to, fn ($q) => $q->whereDate('journal_entries.date', '<=', $to))
            ->groupBy('journal_lines.ledger_account_id')
            ->get([
                'journal_lines.ledger_account_id',
                DB::raw('COALESCE(SUM(journal_lines.debit),0) as debit'),
                DB::raw('COALESCE(SUM(journal_lines.credit),0) as credit'),
            ])
            ->keyBy('ledger_account_id');
    }

    private function baseLines(Company $company)
    {
        return JournalLine::query()->withoutGlobalScopes()
            ->join('journal_entries', 'journal_entries.id', '=', 'journal_lines.journal_entry_id')
            ->where('journal_lines.company_id', $company->id)
            ->where('journal_entries.company_id', $company->id)
            ->where('journal_entries.currency', $company->currency)
            ->whereIn('journal_entries.status', self::COUNTED);
    }

    private function foreignCount(Company $company, ?string $from, ?string $to): int
    {
        return JournalEntry::query()->forCompany($company->id)->whereIn('status', self::COUNTED)
            ->where('currency', '!=', $company->currency)
            ->when($from, fn ($q) => $q->whereDate('date', '>=', $from))
            ->when($to, fn ($q) => $q->whereDate('date', '<=', $to))
            ->count();
    }

    private function accounts(Company $company): Collection
    {
        return LedgerAccount::query()->forCompany($company->id)->orderBy('code')->get();
    }

    private function row(LedgerAccount $a): array
    {
        return ['id' => $a->id, 'code' => $a->code, 'name' => $a->name, 'type' => $a->type];
    }
}
