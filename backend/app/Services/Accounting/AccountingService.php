<?php

namespace App\Services\Accounting;

use App\Models\Company;
use App\Models\FinancialAccount;
use App\Models\Transaction;
use App\Services\AuditLogger;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;

/**
 * Turns the double-entry layer on for a company.
 *
 * Installs the chart of accounts, creates fiscal-year periods, then journalises
 * every opening balance and every existing ledger transaction in date order, so
 * the trial balance agrees with operational balances from day one.
 * Safe to run again: each source record is journalised at most once.
 */
class AccountingService
{
    public function __construct(
        private ChartOfAccountsService $chart,
        private PeriodService $periods,
        private TransactionJournalizer $journalizer,
        private AuditLogger $audit,
    ) {}

    /** @return array{accounts:int, journals:int} */
    public function enable(Company $company, ?int $userId): array
    {
        return DB::transaction(function () use ($company, $userId) {
            $locked = Company::query()->whereKey($company->id)->lockForUpdate()->firstOrFail();

            $this->chart->install($locked);
            $today = CarbonImmutable::today();
            $this->periods->ensureFiscalYear($locked, $today);

            $wasEnabled = $locked->accounting_enabled;
            $locked->forceFill(['accounting_enabled' => true, 'accounting_enabled_at' => $locked->accounting_enabled_at ?? now()])->save();
            $this->journalizer->forget($locked->id);

            $journals = 0;
            FinancialAccount::query()->withoutGlobalScopes()->where('company_id', $locked->id)->orderBy('id')->get()
                ->each(function (FinancialAccount $fa) use (&$journals) {
                    if ($this->journalizer->openingBalance($fa)) {
                        $journals++;
                    }
                });

            // Id order: a reversal is always created after the entry it reverses.
            Transaction::query()->withoutGlobalScopes()->where('company_id', $locked->id)
                ->chunkById(500, function ($chunk) use (&$journals) {
                    foreach ($chunk as $tx) {
                        if ($this->journalizer->journalize($tx)) {
                            $journals++;
                        }
                    }
                });

            if (! $wasEnabled) {
                $this->audit->log('accounting.enabled', $locked, ['accounting_enabled' => false], ['accounting_enabled' => true], 'Turned on double-entry accounting', userId: $userId);
            }

            $company->setRawAttributes($locked->getAttributes(), true);

            return [
                'accounts' => \App\Models\LedgerAccount::query()->forCompany($locked->id)->count(),
                'journals' => $journals,
            ];
        });
    }
}
