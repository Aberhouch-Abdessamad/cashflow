<?php

namespace App\Services;

use App\Exceptions\FinancialOperationException;
use App\Models\FinancialAccount;
use App\Models\Transaction;
use App\Models\Transfer;
use App\Support\Money;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class TransferService
{
    public function __construct(private LedgerService $ledger, private AuditLogger $audit) {}

    /**
     * Moves money between two accounts of the same company atomically.
     * Both account rows are locked in ascending id order to avoid deadlocks.
     */
    public function transfer(int $fromId, int $toId, string $amount, string $date, ?string $description = null): Transfer
    {
        if ($fromId === $toId) {
            throw FinancialOperationException::field('to_account_id', 'Source and destination accounts must be different.');
        }

        return DB::transaction(function () use ($fromId, $toId, $amount, $date, $description) {
            $accounts = FinancialAccount::query()
                ->whereIn('id', [$fromId, $toId])
                ->orderBy('id')
                ->lockForUpdate()
                ->get()
                ->keyBy('id');

            $from = $accounts->get($fromId) ?? throw FinancialOperationException::field('from_account_id', 'Source account not found.', 404);
            $to = $accounts->get($toId) ?? throw FinancialOperationException::field('to_account_id', 'Destination account not found.', 404);

            if ($from->currency !== $to->currency) {
                throw FinancialOperationException::field('to_account_id', 'Transfers between accounts with different currencies are not supported.');
            }

            $reference = 'TRF-'.now()->format('ymd').'-'.strtoupper(Str::random(6));
            $label = $description ?: "Transfer {$from->name} → {$to->name}";

            $transfer = new Transfer;
            $transfer->forceFill([
                'reference' => $reference,
                'from_account_id' => $from->id,
                'to_account_id' => $to->id,
                'amount' => Money::str($amount),
                'date' => $date,
                'description' => $description,
                'status' => 'completed',
                'created_by' => auth()->id(),
            ])->save();

            $out = $this->ledger->post($from, Transaction::TYPE_TRANSFER, Transaction::OUT, $amount, [
                'date' => $date, 'description' => $label, 'reference' => $reference.'-OUT', 'source' => $transfer,
            ]);
            $in = $this->ledger->post($to, Transaction::TYPE_TRANSFER, Transaction::IN, $amount, [
                'date' => $date, 'description' => $label, 'reference' => $reference.'-IN', 'source' => $transfer,
            ]);

            $transfer->forceFill(['out_transaction_id' => $out->id, 'in_transaction_id' => $in->id])->save();

            $this->audit->log('transfer.created', $transfer, [], [
                'from' => $from->name, 'to' => $to->name, 'amount' => Money::str($amount),
            ], "Transferred {$from->currency} ".Money::str($amount)." from {$from->name} to {$to->name}");

            return $transfer->load(['fromAccount', 'toAccount']);
        });
    }

    public function reverse(Transfer $transfer, string $reason): Transfer
    {
        return DB::transaction(function () use ($transfer, $reason) {
            $locked = Transfer::query()->whereKey($transfer->id)->lockForUpdate()->firstOrFail();
            if ($locked->status !== 'completed') {
                throw FinancialOperationException::field('transfer', 'This transfer has already been reversed.', 409);
            }

            // Reverse the inbound leg first (takes the money back out of the destination).
            foreach ([$locked->in_transaction_id, $locked->out_transaction_id] as $txId) {
                $tx = Transaction::query()->find($txId);
                if ($tx && $tx->status === 'posted') {
                    $this->ledger->reverse($tx, 'Transfer reversed: '.$reason);
                }
            }

            $locked->forceFill(['status' => 'reversed'])->save();
            $this->audit->log('transfer.reversed', $locked, ['status' => 'completed'], ['status' => 'reversed', 'reason' => $reason]);

            return $locked;
        });
    }
}
