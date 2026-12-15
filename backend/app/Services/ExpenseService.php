<?php

namespace App\Services;

use App\Exceptions\FinancialOperationException;
use App\Models\Expense;
use App\Models\FinancialAccount;
use App\Models\Transaction;
use App\Models\User;
use App\Notifications\ExpenseApproved;
use App\Notifications\ExpenseProcessed;
use App\Notifications\ExpenseRejected;
use App\Notifications\ExpenseSubmitted;
use App\Support\Money;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

/**
 * Expense workflow: pending → approved → paid  (or rejected / cancelled).
 * Processing (payment) is idempotent: the expense row is locked and its status re-checked,
 * and expenses.transaction_id is UNIQUE, so an expense can never be paid twice.
 */
class ExpenseService
{
    public function __construct(
        private LedgerService $ledger,
        private DocumentNumberService $numbers,
        private AttachmentService $attachments,
        private BudgetService $budgets,
        private NotificationTargets $targets,
        private AuditLogger $audit,
    ) {}

    /** @param UploadedFile[] $files */
    public function submit(array $data, User $user, array $files = [], bool $allowPossibleDuplicate = false): Expense
    {
        $company = current_company();
        $fingerprint = $this->fingerprint($company->id, $data);

        $duplicate = Expense::query()
            ->where('fingerprint', $fingerprint)
            ->whereNotIn('status', [Expense::REJECTED, Expense::CANCELLED])
            ->first();

        if ($duplicate) {
            $hard = ! empty($data['vendor_invoice_number']);
            if ($hard || ! $allowPossibleDuplicate) {
                throw new FinancialOperationException(
                    $hard
                        ? "This supplier invoice was already submitted as {$duplicate->reference}."
                        : "A similar expense already exists ({$duplicate->reference}). Confirm to submit anyway.",
                    ['duplicate' => [$duplicate->reference]],
                    409,
                );
            }
        }

        $expense = DB::transaction(function () use ($data, $user, $files, $company, $fingerprint) {
            $expense = new Expense;
            $expense->fill($data);
            $expense->forceFill([
                'reference' => $this->numbers->nextExpenseReference($company->id),
                'requested_by' => $user->id,
                'currency' => $company->currency,
                'amount' => Money::str($data['amount']),
                'tax_amount' => Money::str($data['tax_amount'] ?? '0'),
                'status' => Expense::PENDING,
                'fingerprint' => $fingerprint,
            ])->save();

            foreach ($files as $file) {
                $this->attachments->store($expense, $file);
            }

            $this->audit->log('expense.submitted', $expense, [], ['reference' => $expense->reference, 'amount' => (string) $expense->amount]);

            return $expense;
        });

        $this->safeNotify(fn () => $this->targets->send(
            $this->targets->withPermission($company->id, 'expenses.approve', $user->id),
            new ExpenseSubmitted($expense->id, $expense->reference, $expense->title, (string) $expense->amount, $expense->currency, $user->name, $company->id),
        ));

        return $expense;
    }

    public function update(Expense $expense, array $data): Expense
    {
        if ($expense->status !== Expense::PENDING) {
            throw FinancialOperationException::field('status', 'Only pending expenses can be edited.', 409);
        }

        $original = $expense->getOriginal();
        $expense->fill($data);
        $expense->amount = Money::str($expense->amount);
        $expense->fingerprint = $this->fingerprint($expense->company_id, $expense->only(['supplier_id', 'vendor_invoice_number', 'amount', 'expense_date', 'title']));
        $expense->save();
        $this->audit->changes('expense.updated', $expense, $original);

        return $expense;
    }

    public function approve(Expense $expense, User $approver, ?string $note = null): Expense
    {
        $expense = DB::transaction(function () use ($expense, $approver) {
            $locked = $this->lock($expense);
            $this->assertStatus($locked, Expense::PENDING, 'approved');
            $this->assertNotSelfApproval($locked, $approver);

            $locked->forceFill(['status' => Expense::APPROVED, 'approved_by' => $approver->id, 'approved_at' => now()])->save();
            $this->audit->log('expense.approved', $locked, ['status' => 'pending'], ['status' => 'approved']);

            return $locked;
        });

        $this->safeNotify(fn () => $this->targets->send(
            [$expense->requester],
            new ExpenseApproved($expense->id, $expense->reference, $expense->title, $approver->name, $expense->company_id),
        ));

        return $expense;
    }

    public function reject(Expense $expense, User $approver, string $reason): Expense
    {
        $expense = DB::transaction(function () use ($expense, $approver, $reason) {
            $locked = $this->lock($expense);
            if (! in_array($locked->status, [Expense::PENDING, Expense::APPROVED], true)) {
                throw FinancialOperationException::field('status', "Expense is {$locked->status} and cannot be rejected.", 409);
            }
            $this->assertNotSelfApproval($locked, $approver);

            $old = $locked->status;
            $locked->forceFill([
                'status' => Expense::REJECTED,
                'rejected_by' => $approver->id,
                'rejected_at' => now(),
                'rejection_reason' => $reason,
            ])->save();
            $this->audit->log('expense.rejected', $locked, ['status' => $old], ['status' => 'rejected', 'reason' => $reason]);

            return $locked;
        });

        $this->safeNotify(fn () => $this->targets->send(
            [$expense->requester],
            new ExpenseRejected($expense->id, $expense->reference, $expense->title, $reason, $expense->company_id),
        ));

        return $expense;
    }

    /** Pays an approved expense from an account. Safe against double-processing. */
    public function process(Expense $expense, User $processor, int $accountId, string $paymentDate, ?string $method = null): Expense
    {
        $expense = DB::transaction(function () use ($expense, $processor, $accountId, $paymentDate, $method) {
            $locked = $this->lock($expense);
            if ($locked->status === Expense::PAID || $locked->transaction_id) {
                throw FinancialOperationException::field('status', "Expense {$locked->reference} has already been paid.", 409);
            }
            $this->assertStatus($locked, Expense::APPROVED, 'paid');

            $account = FinancialAccount::query()->findOrFail($accountId);
            if ($account->currency !== $locked->currency) {
                throw FinancialOperationException::field('financial_account_id', "Select an account in {$locked->currency}.");
            }

            $this->budgets->assertWithinHardLimits($locked->company_id, $locked->category_id, $locked->department_id, $paymentDate, (string) $locked->amount);

            $tx = $this->ledger->post($account, Transaction::TYPE_EXPENSE, Transaction::OUT, (string) $locked->amount, [
                'category_id' => $locked->category_id,
                'department_id' => $locked->department_id,
                'supplier_id' => $locked->supplier_id,
                'tax_amount' => (string) $locked->tax_amount,
                'date' => $paymentDate,
                'description' => "{$locked->reference}: {$locked->title}",
                'payment_method' => $method,
                'source' => $locked,
                'created_by' => $processor->id,
            ]);

            $locked->forceFill([
                'status' => Expense::PAID,
                'processed_by' => $processor->id,
                'processed_at' => now(),
                'financial_account_id' => $account->id,
                'transaction_id' => $tx->id,
            ])->save();

            $this->audit->log('expense.processed', $locked, ['status' => 'approved'], [
                'status' => 'paid', 'transaction' => $tx->reference, 'account' => $account->name,
            ]);

            return $locked;
        });

        $this->budgets->checkAlertsFor($expense->company_id, $paymentDate);
        $this->safeNotify(fn () => $this->targets->send(
            [$expense->requester],
            new ExpenseProcessed($expense->id, $expense->reference, $expense->title, (string) $expense->amount, $expense->currency, $expense->company_id),
        ));

        return $expense;
    }

    public function cancel(Expense $expense, User $user): Expense
    {
        return DB::transaction(function () use ($expense) {
            $locked = $this->lock($expense);
            $this->assertStatus($locked, Expense::PENDING, 'cancelled');
            $locked->forceFill(['status' => Expense::CANCELLED])->save();
            $this->audit->log('expense.cancelled', $locked, ['status' => 'pending'], ['status' => 'cancelled']);

            return $locked;
        });
    }

    /** Reverses the payment of a paid expense; the expense returns to "approved". */
    public function reversePayment(Expense $expense, string $reason): Expense
    {
        return DB::transaction(function () use ($expense, $reason) {
            $locked = $this->lock($expense);
            if ($locked->status !== Expense::PAID || ! $locked->transaction_id) {
                throw FinancialOperationException::field('status', 'Only paid expenses can have their payment reversed.', 409);
            }

            $tx = Transaction::query()->findOrFail($locked->transaction_id);
            if ($tx->status === 'posted') {
                $this->ledger->reverse($tx, 'Expense payment reversed: '.$reason);
            }

            $locked->forceFill([
                'status' => Expense::APPROVED,
                'transaction_id' => null,
                'processed_by' => null,
                'processed_at' => null,
                'financial_account_id' => null,
            ])->save();

            $this->audit->log('expense.payment_reversed', $locked, ['status' => 'paid', 'transaction' => $tx->reference], ['status' => 'approved', 'reason' => $reason]);

            return $locked;
        });
    }

    private function lock(Expense $expense): Expense
    {
        return Expense::query()->whereKey($expense->id)->lockForUpdate()->firstOrFail();
    }

    private function assertStatus(Expense $expense, string $expected, string $target): void
    {
        if ($expense->status !== $expected) {
            throw FinancialOperationException::field('status', "Expense is {$expense->status} and cannot be {$target}.", 409);
        }
    }

    /** Segregation of duties: requesters cannot approve their own expenses (company owners excepted). */
    private function assertNotSelfApproval(Expense $expense, User $approver): void
    {
        if ($expense->requested_by === $approver->id && current_company()?->owner_id !== $approver->id) {
            throw FinancialOperationException::field('status', 'You cannot approve or reject your own expense request.', 403);
        }
    }

    public function fingerprint(int $companyId, array $data): string
    {
        $date = $data['expense_date'] ?? '';
        if ($date instanceof \DateTimeInterface) {
            $date = $date->format('Y-m-d');
        }

        $parts = [
            $companyId,
            $data['supplier_id'] ?? '-',
            ! empty($data['vendor_invoice_number'])
                ? 'inv:'.strtolower(preg_replace('/\s+/', '', (string) $data['vendor_invoice_number']))
                : 'title:'.strtolower(trim((string) ($data['title'] ?? ''))).'|'.$date,
            Money::str($data['amount'] ?? '0'),
        ];

        return hash('sha256', implode('|', $parts));
    }

    private function safeNotify(callable $fn): void
    {
        try {
            $fn();
        } catch (\Throwable $e) {
            Log::warning('Expense notification failed', ['error' => $e->getMessage()]);
        }
    }
}
