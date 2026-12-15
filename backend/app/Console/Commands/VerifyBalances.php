<?php

namespace App\Console\Commands;

use App\Models\Company;
use App\Models\FinancialAccount;
use App\Models\LedgerAccount;
use App\Services\LedgerService;
use App\Support\Money;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

class VerifyBalances extends Command
{
    protected $signature = 'flowcash:verify-balances';

    protected $description = 'Integrity check: cached balances equal the ledger, and (with accounting on) journals balance and match bank accounts.';

    public function handle(LedgerService $ledger): int
    {
        $mismatches = 0;
        FinancialAccount::query()->withoutGlobalScope('company')->chunkById(200, function ($accounts) use ($ledger, &$mismatches) {
            foreach ($accounts as $account) {
                $computed = $ledger->computedBalance($account);
                if (Money::cmp($computed, $account->current_balance) !== 0) {
                    $mismatches++;
                    Log::critical('Account balance mismatch', ['account' => $account->id, 'cached' => (string) $account->current_balance, 'computed' => $computed]);
                    $this->error("Account #{$account->id} cached {$account->current_balance} ≠ computed {$computed}");
                }
            }
        });

        // Double-entry checks for companies with accounting on: every posted entry balances,
        // and each bank ledger account equals its financial account's cached balance.
        Company::query()->where('accounting_enabled', true)->each(function (Company $company) use (&$mismatches) {
            $unbalanced = DB::table('journal_lines')
                ->join('journal_entries', 'journal_entries.id', '=', 'journal_lines.journal_entry_id')
                ->where('journal_entries.company_id', $company->id)
                ->whereIn('journal_entries.status', ['posted', 'reversed'])
                ->groupBy('journal_entries.id', 'journal_entries.number')
                ->havingRaw('SUM(journal_lines.debit) <> SUM(journal_lines.credit)')
                ->pluck('journal_entries.number');
            foreach ($unbalanced as $number) {
                $mismatches++;
                Log::critical('Unbalanced journal entry', ['company' => $company->id, 'entry' => $number]);
                $this->error("Company #{$company->id}: journal {$number} does not balance");
            }

            LedgerAccount::query()->forCompany($company->id)->whereNotNull('financial_account_id')->with('financialAccount')->each(function (LedgerAccount $la) use ($company, &$mismatches) {
                $fa = $la->financialAccount;
                if (! $fa) {
                    return;
                }
                $sums = DB::table('journal_lines')->join('journal_entries', 'journal_entries.id', '=', 'journal_lines.journal_entry_id')
                    ->where('journal_lines.ledger_account_id', $la->id)->whereIn('journal_entries.status', ['posted', 'reversed'])
                    ->selectRaw('COALESCE(SUM(debit),0) d, COALESCE(SUM(credit),0) c')->first();
                $net = Money::sub((string) $sums->d, (string) $sums->c);
                $journalBalance = $la->type === LedgerAccount::LIABILITY ? $net->negated() : $net;
                // Credit-card ledger accounts are liabilities: a negative card balance is a positive liability.
                $expected = $la->type === LedgerAccount::LIABILITY ? Money::of($fa->current_balance)->negated() : Money::of($fa->current_balance);
                if (! $journalBalance->isEqualTo($expected)) {
                    $mismatches++;
                    Log::critical('Ledger account out of step with financial account', ['company' => $company->id, 'ledger_account' => $la->id, 'journal' => (string) $journalBalance, 'cached' => (string) $expected]);
                    $this->error("Company #{$company->id}: {$la->code} {$la->name} journal {$journalBalance} ≠ account {$expected}");
                }
            });
        });

        $mismatches ? $this->warn("{$mismatches} mismatch(es) found.") : $this->info('All balances consistent.');

        return $mismatches ? self::FAILURE : self::SUCCESS;
    }
}
