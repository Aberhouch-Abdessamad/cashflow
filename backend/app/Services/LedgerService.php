<?php

namespace App\Services;

use App\Exceptions\FinancialOperationException;
use App\Models\BankStatement;
use App\Models\BankStatementLine;
use App\Models\FinancialAccount;
use App\Models\Transaction;
use App\Services\Accounting\TransactionJournalizer;
use App\Support\Money;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * The single entry point for anything that changes an account balance.
 *
 * Guarantees:
 *  - every balance change is an immutable Transaction row with balance_after;
 *  - the account row is locked (SELECT ... FOR UPDATE) for the duration of the DB transaction,
 *    so concurrent postings are serialized and balances never drift;
 *  - arithmetic is exact decimal (brick/math), never float.
 */
class LedgerService
{
    /** Account types that may not go below zero. */
    private const NO_OVERDRAFT = ['cash', 'mobile_money'];

    public function __construct(private AuditLogger $audit, private TransactionJournalizer $journalizer) {}

    /**
     * @param  array{category_id?:int|null,department_id?:int|null,customer_id?:int|null,supplier_id?:int|null,
     *               description?:string|null,reference?:string|null,payment_method?:string|null,tax_amount?:string|null,
     *               source?:Model|null,created_by?:int|null,date?:string|\DateTimeInterface,allow_inactive?:bool,
     *               allow_overdraft?:bool,reversal_of_id?:int|null}  $attrs
     */
    public function post(FinancialAccount|int $account, string $type, string $direction, string|int $amount, array $attrs = []): Transaction
    {
        if (! in_array($direction, [Transaction::IN, Transaction::OUT], true)) {
            throw new \InvalidArgumentException("Invalid direction [{$direction}].");
        }

        $amount = Money::round($amount);
        if (! $amount->isPositive()) {
            throw FinancialOperationException::field('amount', 'Amount must be greater than zero.');
        }

        return DB::transaction(function () use ($account, $type, $direction, $amount, $attrs) {
            $accountId = $account instanceof FinancialAccount ? $account->id : $account;

            /** @var FinancialAccount $locked */
            $locked = FinancialAccount::query()->whereKey($accountId)->lockForUpdate()->firstOrFail();

            if (! $locked->is_active && empty($attrs['allow_inactive'])) {
                throw FinancialOperationException::field('financial_account_id', "Account \"{$locked->name}\" is inactive.");
            }

            $current = Money::of($locked->current_balance);
            $newBalance = $direction === Transaction::IN ? $current->plus($amount) : $current->minus($amount);

            if ($direction === Transaction::OUT
                && in_array($locked->type, self::NO_OVERDRAFT, true)
                && $newBalance->isNegative()
                && empty($attrs['allow_overdraft'])) {
                throw FinancialOperationException::field(
                    'amount',
                    "Insufficient funds in \"{$locked->name}\". Available: {$locked->currency} ".Money::str($current).'.'
                );
            }

            $source = $attrs['source'] ?? null;

            $tx = new Transaction;
            $tx->forceFill([
                'company_id' => $locked->company_id,
                'financial_account_id' => $locked->id,
                'category_id' => $attrs['category_id'] ?? null,
                'department_id' => $attrs['department_id'] ?? null,
                'customer_id' => $attrs['customer_id'] ?? null,
                'supplier_id' => $attrs['supplier_id'] ?? null,
                'type' => $type,
                'direction' => $direction,
                'amount' => Money::str($amount),
                'tax_amount' => Money::str($attrs['tax_amount'] ?? '0'),
                'balance_after' => Money::str($newBalance),
                'date' => $attrs['date'] ?? now()->toDateString(),
                'reference' => $attrs['reference'] ?? $this->reference($type),
                'description' => isset($attrs['description']) ? Str::limit((string) $attrs['description'], 250) : null,
                'payment_method' => $attrs['payment_method'] ?? null,
                'status' => 'posted',
                'source_type' => $source?->getMorphClass(),
                'source_id' => $source?->getKey(),
                'reversal_of_id' => $attrs['reversal_of_id'] ?? null,
                'created_by' => $attrs['created_by'] ?? auth()->id(),
            ])->save();

            $locked->forceFill(['current_balance' => Money::str($newBalance)])->save();

            // Double-entry mirror (no-op unless the company has accounting turned on).
            // Inside this DB transaction, so a closed period rolls the posting back.
            $this->journalizer->journalize($tx);

            if ($account instanceof FinancialAccount) {
                $account->current_balance = Money::str($newBalance);
            }

            return $tx;
        });
    }

    /**
     * Posts the exact opposite of a ledger entry and marks the original as reversed.
     * Callers that own a business document (invoice payment, expense, transfer) should use
     * ReversalService, which keeps the document in sync.
     */
    public function reverse(Transaction $transaction, string $reason, ?int $userId = null): Transaction
    {
        return DB::transaction(function () use ($transaction, $reason, $userId) {
            /** @var Transaction $original */
            $original = Transaction::query()->whereKey($transaction->id)->lockForUpdate()->firstOrFail();

            if ($original->status !== 'posted') {
                throw FinancialOperationException::field('transaction', 'This transaction has already been reversed.', 409);
            }
            if ($original->type === Transaction::TYPE_REVERSAL) {
                throw FinancialOperationException::field('transaction', 'A reversal entry cannot itself be reversed.', 409);
            }

            // A transaction that cleared a statement line: blocked if that statement is completed,
            // otherwise the match is released so the statement shows the line as unmatched again.
            $matchedLine = BankStatementLine::query()->withoutGlobalScopes()->where('transaction_id', $original->id)->lockForUpdate()->first();
            if ($matchedLine) {
                $completed = BankStatement::query()->withoutGlobalScopes()->whereKey($matchedLine->bank_statement_id)->where('status', 'completed')->exists();
                if ($completed) {
                    throw FinancialOperationException::field('transaction', "{$original->reference} is part of a completed bank reconciliation. Reopen that statement first.", 409);
                }
                $matchedLine->forceFill(['status' => 'unmatched', 'transaction_id' => null, 'matched_at' => null, 'matched_by' => null, 'match_method' => null])->save();
            }

            $reversal = $this->post(
                $original->financial_account_id,
                Transaction::TYPE_REVERSAL,
                $original->direction === Transaction::IN ? Transaction::OUT : Transaction::IN,
                (string) $original->amount,
                [
                    'category_id' => $original->category_id,
                    'department_id' => $original->department_id,
                    'customer_id' => $original->customer_id,
                    'supplier_id' => $original->supplier_id,
                    'description' => 'Reversal of '.$original->reference.': '.$reason,
                    'reference' => 'REV-'.$original->reference,
                    'date' => now()->toDateString(),
                    'source' => $original,
                    'reversal_of_id' => $original->id,
                    'created_by' => $userId ?? auth()->id(),
                    'allow_inactive' => true,
                    'allow_overdraft' => true,
                ],
            );

            $original->forceFill([
                'status' => 'reversed',
                'reversed_by_id' => $reversal->id,
                'reversal_reason' => Str::limit($reason, 250),
            ])->save();

            $this->audit->log('transaction.reversed', $original, ['status' => 'posted'], [
                'status' => 'reversed', 'reversal_reference' => $reversal->reference, 'reason' => $reason,
            ], "Reversed {$original->reference} ({$original->amount})");

            $transaction->setRawAttributes($original->getAttributes(), true);

            return $reversal;
        });
    }

    /**
     * Sets the account balance to a target value by posting the difference as an adjustment.
     * Returns null when no adjustment is needed.
     */
    public function adjustTo(FinancialAccount $account, string $targetBalance, string $reason, ?Model $source = null): ?Transaction
    {
        return DB::transaction(function () use ($account, $targetBalance, $reason, $source) {
            $locked = FinancialAccount::query()->whereKey($account->id)->lockForUpdate()->firstOrFail();
            $diff = Money::sub($targetBalance, $locked->current_balance);

            if ($diff->isZero()) {
                return null;
            }

            $tx = $this->post($locked, Transaction::TYPE_ADJUSTMENT, $diff->isPositive() ? Transaction::IN : Transaction::OUT, (string) $diff->abs(), [
                'description' => 'Balance adjustment: '.$reason,
                'source' => $source,
                'allow_inactive' => true,
                'allow_overdraft' => true,
            ]);

            $this->audit->log('account.adjusted', $locked, ['balance' => (string) $locked->current_balance], [
                'balance' => Money::str($targetBalance), 'reason' => $reason,
            ]);

            $account->current_balance = Money::str($targetBalance);

            return $tx;
        });
    }

    /** Recomputes an account balance from its opening balance and posted ledger entries (integrity check). */
    public function computedBalance(FinancialAccount $account): string
    {
        $in = (string) (Transaction::query()->where('financial_account_id', $account->id)->where('direction', Transaction::IN)->sum('amount') ?: '0');
        $out = (string) (Transaction::query()->where('financial_account_id', $account->id)->where('direction', Transaction::OUT)->sum('amount') ?: '0');

        return Money::str(Money::of($account->opening_balance)->plus(Money::of($in))->minus(Money::of($out)));
    }

    public function reference(string $type): string
    {
        $prefix = match ($type) {
            Transaction::TYPE_INCOME => 'INC',
            Transaction::TYPE_EXPENSE => 'EXP',
            Transaction::TYPE_TRANSFER => 'TRF',
            Transaction::TYPE_ADJUSTMENT => 'ADJ',
            Transaction::TYPE_REVERSAL => 'REV',
            default => 'TXN',
        };

        return $prefix.'-'.now()->format('ymd').'-'.strtoupper(Str::random(6));
    }
}
