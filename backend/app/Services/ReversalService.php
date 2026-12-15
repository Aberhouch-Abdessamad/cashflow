<?php

namespace App\Services;

use App\Exceptions\FinancialOperationException;
use App\Models\Expense;
use App\Models\InvoicePayment;
use App\Models\Transaction;
use App\Models\Transfer;

/**
 * Reverses a ledger entry while keeping the business document that produced it consistent.
 */
class ReversalService
{
    public function __construct(
        private LedgerService $ledger,
        private TransferService $transfers,
        private InvoiceService $invoices,
        private ExpenseService $expenses,
    ) {}

    public function reverse(Transaction $tx, string $reason): Transaction
    {
        if ($tx->status !== 'posted' || $tx->type === Transaction::TYPE_REVERSAL) {
            throw FinancialOperationException::field('transaction', 'This transaction cannot be reversed.', 409);
        }

        $source = $tx->source;

        return match (true) {
            $source instanceof Transfer => tap($tx, fn () => $this->transfers->reverse($source, $reason))->refresh(),
            $source instanceof InvoicePayment => tap($tx, fn () => $this->invoices->reversePayment($source, $reason))->refresh(),
            $source instanceof Expense => tap($tx, fn () => $this->expenses->reversePayment($source, $reason))->refresh(),
            default => tap($tx, fn () => $this->ledger->reverse($tx, $reason))->refresh(),
        };
    }
}
