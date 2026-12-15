<?php

namespace App\Services;

use App\Models\FinancialAccount;
use App\Models\Reconciliation;
use App\Support\Money;
use Illuminate\Support\Facades\DB;

class ReconciliationService
{
    public function __construct(private LedgerService $ledger, private AuditLogger $audit) {}

    /**
     * Compares a bank/cash statement balance with the system balance.
     * Optionally posts an adjustment entry for the difference (never edits history).
     */
    public function reconcile(FinancialAccount $account, string $statementDate, string $statementBalance, bool $createAdjustment, ?string $notes = null): Reconciliation
    {
        return DB::transaction(function () use ($account, $statementDate, $statementBalance, $createAdjustment, $notes) {
            $locked = FinancialAccount::query()->whereKey($account->id)->lockForUpdate()->firstOrFail();
            $system = Money::of($locked->current_balance);
            $difference = Money::sub($statementBalance, $system);

            $rec = new Reconciliation;
            $rec->forceFill([
                'financial_account_id' => $locked->id,
                'statement_date' => $statementDate,
                'statement_balance' => Money::str($statementBalance),
                'system_balance' => Money::str($system),
                'difference' => Money::str($difference),
                'status' => $difference->isZero() ? 'balanced' : ($createAdjustment ? 'adjusted' : 'discrepancy'),
                'notes' => $notes,
                'reconciled_by' => auth()->id(),
            ])->save();

            if (! $difference->isZero() && $createAdjustment) {
                $tx = $this->ledger->adjustTo($locked, Money::str($statementBalance), 'Reconciliation on '.$statementDate, $rec);
                $rec->forceFill(['adjustment_transaction_id' => $tx?->id])->save();
            }

            if ($difference->isZero() || $createAdjustment) {
                $locked->forceFill([
                    'last_reconciled_at' => $statementDate,
                    'last_reconciled_balance' => Money::str($statementBalance),
                ])->save();
            }

            $this->audit->log('account.reconciled', $locked, [], [
                'statement_balance' => Money::str($statementBalance),
                'system_balance' => Money::str($system),
                'difference' => Money::str($difference),
                'status' => $rec->status,
            ]);

            return $rec->load('account');
        });
    }
}
