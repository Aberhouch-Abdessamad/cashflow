<?php

namespace App\Services;

use App\Exceptions\FinancialOperationException;
use App\Mail\InvoiceMail;
use App\Models\Category;
use App\Models\Customer;
use App\Models\Invoice;
use App\Models\InvoiceItem;
use App\Models\InvoicePayment;
use App\Models\Transaction;
use App\Models\User;
use App\Notifications\InvoicePaymentReceived;
use App\Support\Money;
use Barryvdh\DomPDF\Facade\Pdf;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;

class InvoiceService
{
    public function __construct(
        private InvoiceCalculator $calculator,
        private DocumentNumberService $numbers,
        private LedgerService $ledger,
        private AuditLogger $audit,
        private PlanLimitService $limits,
    ) {}

    public function create(array $data, User $user): Invoice
    {
        $company = current_company()->loadMissing('subscription.plan');
        $this->limits->ensureCanCreateInvoice($company);

        return DB::transaction(function () use ($data, $user, $company) {
            $customer = Customer::query()->findOrFail($data['customer_id']);

            $invoice = new Invoice;
            $invoice->fill(Arr::except($data, ['items']));
            $invoice->forceFill([
                'number' => $this->numbers->nextInvoiceNumber($company->id),
                'currency' => $customer->currency ?: $company->currency,
                'status' => Invoice::DRAFT,
                'created_by' => $user->id,
                'terms' => $data['terms'] ?? $company->invoice_terms,
                'notes' => $data['notes'] ?? $company->invoice_notes,
            ]);
            $this->applyTotals($invoice, $data['items'], $data['discount_type'] ?? null, $data['discount_value'] ?? '0');
            $invoice->save();
            $this->syncItems($invoice, $data['items'], $data['discount_type'] ?? null, $data['discount_value'] ?? '0');

            $this->audit->log('invoice.created', $invoice, [], ['number' => $invoice->number, 'total' => (string) $invoice->total]);

            return $invoice;
        });
    }

    public function update(Invoice $invoice, array $data): Invoice
    {
        if (! $invoice->isEditable()) {
            throw FinancialOperationException::field('status', 'Only draft invoices can be edited.', 409);
        }

        return DB::transaction(function () use ($invoice, $data) {
            $old = ['total' => (string) $invoice->total];
            $invoice->fill(Arr::except($data, ['items']));
            if (isset($data['customer_id'])) {
                $customer = Customer::query()->findOrFail($data['customer_id']);
                $invoice->currency = $customer->currency ?: current_company()->currency;
            }
            $this->applyTotals($invoice, $data['items'], $data['discount_type'] ?? null, $data['discount_value'] ?? '0');
            $invoice->save();
            $this->syncItems($invoice, $data['items'], $data['discount_type'] ?? null, $data['discount_value'] ?? '0');

            $this->audit->log('invoice.updated', $invoice, $old, ['total' => (string) $invoice->total]);

            return $invoice;
        });
    }

    /**
     * Finalises a draft (status → sent). When $email is true the PDF is e-mailed to the customer;
     * mail failures leave the invoice untouched and surface a clear error.
     */
    public function send(Invoice $invoice, bool $email, ?string $to = null, ?string $message = null): Invoice
    {
        if ($invoice->status === Invoice::VOID) {
            throw FinancialOperationException::field('status', 'A void invoice cannot be sent.', 409);
        }

        if ($email) {
            $to = $to ?: $invoice->customer?->email;
            if (! $to) {
                throw FinancialOperationException::field('email', 'The customer has no email address. Add one or provide a recipient.');
            }

            try {
                Mail::to($to)->send(new InvoiceMail($invoice->load(['customer', 'items', 'company']), $this->pdf($invoice), $message));
            } catch (\Throwable $e) {
                Log::error('Invoice email failed', ['invoice' => $invoice->id, 'error' => $e->getMessage()]);
                throw new FinancialOperationException('The invoice email could not be delivered. Check the mail server configuration (MAIL_*) and try again.', [], 503);
            }
        }

        if ($invoice->status === Invoice::DRAFT) {
            $invoice->forceFill(['status' => Invoice::SENT])->save();
        }
        $invoice->forceFill(['sent_at' => now()])->save();
        $this->refreshStatus($invoice);

        $this->audit->log($email ? 'invoice.emailed' : 'invoice.finalized', $invoice, [], array_filter(['to' => $to]));

        return $invoice;
    }

    public function void(Invoice $invoice, string $reason): Invoice
    {
        return DB::transaction(function () use ($invoice, $reason) {
            $locked = Invoice::query()->whereKey($invoice->id)->lockForUpdate()->firstOrFail();

            if ($locked->status === Invoice::VOID) {
                throw FinancialOperationException::field('status', 'Invoice is already void.', 409);
            }
            if (Money::of($locked->amount_paid)->isPositive()) {
                throw FinancialOperationException::field('status', 'This invoice has payments. Reverse the payments before voiding it.', 409);
            }

            $old = $locked->status;
            $locked->forceFill([
                'status' => Invoice::VOID,
                'voided_at' => now(),
                'void_reason' => $reason,
                'balance_due' => '0.00',
            ])->save();

            $this->audit->log('invoice.voided', $locked, ['status' => $old], ['status' => 'void', 'reason' => $reason]);

            return $locked;
        });
    }

    /** Records a (partial) payment. Overpayment is rejected; the invoice row is locked. */
    public function recordPayment(Invoice $invoice, array $data, User $user): InvoicePayment
    {
        $payment = DB::transaction(function () use ($invoice, $data, $user) {
            /** @var Invoice $locked */
            $locked = Invoice::query()->whereKey($invoice->id)->lockForUpdate()->firstOrFail();

            if (! $locked->isOpen()) {
                $msg = $locked->status === Invoice::DRAFT
                    ? 'Finalize (send) the invoice before recording payments.'
                    : 'This invoice cannot receive payments (status: '.$locked->status.').';
                throw FinancialOperationException::field('status', $msg, 409);
            }

            $amount = Money::round($data['amount']);
            if ($amount->isGreaterThan(Money::of($locked->balance_due))) {
                throw FinancialOperationException::field('amount', "Payment exceeds the outstanding balance of {$locked->currency} {$locked->balance_due}.");
            }

            $account = \App\Models\FinancialAccount::query()->findOrFail($data['financial_account_id']);
            if ($account->currency !== $locked->currency) {
                throw FinancialOperationException::field('financial_account_id', "Select an account in {$locked->currency}.");
            }

            $payment = new InvoicePayment;
            $payment->forceFill([
                'company_id' => $locked->company_id,
                'invoice_id' => $locked->id,
                'financial_account_id' => $account->id,
                'amount' => Money::str($amount),
                'payment_date' => $data['payment_date'],
                'method' => $data['method'] ?? 'bank_transfer',
                'reference' => $data['reference'] ?? null,
                'notes' => $data['notes'] ?? null,
                'status' => 'completed',
                'recorded_by' => $user->id,
            ])->save();

            // Tax portion of this receipt, proportional to the invoice's tax share (cash-basis tax reporting).
            $taxPortion = Money::of($locked->total)->isZero()
                ? Money::zero()
                : Money::round($amount->multipliedBy(Money::of($locked->tax_total))->dividedBy(Money::of($locked->total), 6, \Brick\Math\RoundingMode::HalfUp));

            $tx = $this->ledger->post($account, Transaction::TYPE_INCOME, Transaction::IN, Money::str($amount), [
                'category_id' => $data['category_id'] ?? Category::query()->where('type', 'income')->where('name', 'Sales')->value('id'),
                'customer_id' => $locked->customer_id,
                'tax_amount' => Money::str($taxPortion),
                'date' => $data['payment_date'],
                'description' => "Payment for invoice {$locked->number}",
                'payment_method' => $data['method'] ?? 'bank_transfer',
                'source' => $payment,
                'created_by' => $user->id,
            ]);

            $payment->forceFill(['transaction_id' => $tx->id])->save();

            $paid = Money::of($locked->amount_paid)->plus($amount);
            $locked->forceFill([
                'amount_paid' => Money::str($paid),
                'balance_due' => Money::str(Money::of($locked->total)->minus($paid)),
            ])->save();
            $this->refreshStatus($locked);

            $this->audit->log('invoice.payment_recorded', $locked, [], [
                'amount' => Money::str($amount), 'balance_due' => (string) $locked->balance_due, 'transaction' => $tx->reference,
            ]);

            $invoice->setRawAttributes($locked->getAttributes(), true);

            return $payment;
        });

        $this->notifyPayment($invoice, $payment);

        return $payment;
    }

    public function reversePayment(InvoicePayment $payment, string $reason): InvoicePayment
    {
        return DB::transaction(function () use ($payment, $reason) {
            $locked = InvoicePayment::query()->whereKey($payment->id)->lockForUpdate()->firstOrFail();
            if ($locked->status !== 'completed') {
                throw FinancialOperationException::field('payment', 'This payment has already been reversed.', 409);
            }

            $invoice = Invoice::query()->whereKey($locked->invoice_id)->lockForUpdate()->firstOrFail();

            if ($locked->transaction_id && ($tx = Transaction::query()->find($locked->transaction_id)) && $tx->status === 'posted') {
                $this->ledger->reverse($tx, 'Invoice payment reversed: '.$reason);
            }

            $locked->forceFill(['status' => 'reversed'])->save();

            $paid = Money::of($invoice->amount_paid)->minus(Money::of($locked->amount));
            $invoice->forceFill([
                'amount_paid' => Money::str(Money::max($paid, '0')),
                'balance_due' => Money::str(Money::of($invoice->total)->minus(Money::max($paid, '0'))),
                'paid_at' => null,
            ])->save();
            $this->refreshStatus($invoice);

            $this->audit->log('invoice.payment_reversed', $invoice, [], ['amount' => (string) $locked->amount, 'reason' => $reason]);

            return $locked;
        });
    }

    /** Derives the lifecycle status from amounts and due date. */
    public function refreshStatus(Invoice $invoice): Invoice
    {
        if (in_array($invoice->status, [Invoice::DRAFT, Invoice::VOID], true)) {
            return $invoice;
        }

        $balance = Money::of($invoice->balance_due);
        $paid = Money::of($invoice->amount_paid);

        $status = match (true) {
            ! $balance->isPositive() => Invoice::PAID,
            $invoice->due_date->lt(today()) => Invoice::OVERDUE,
            $paid->isPositive() => Invoice::PARTIALLY_PAID,
            default => Invoice::SENT,
        };

        $invoice->forceFill([
            'status' => $status,
            'paid_at' => $status === Invoice::PAID ? ($invoice->paid_at ?? now()) : null,
        ])->save();

        return $invoice;
    }

    public function pdf(Invoice $invoice): string
    {
        $invoice->loadMissing(['customer', 'items', 'company', 'payments' => fn ($q) => $q->where('status', 'completed')]);

        return Pdf::loadView('pdf.invoice', [
            'invoice' => $invoice,
            'company' => $invoice->company,
            'logo' => $this->logoDataUri($invoice->company),
        ])->setPaper('a4')->output();
    }

    private function logoDataUri($company): ?string
    {
        if (! $company?->logo_path) {
            return null;
        }
        try {
            $disk = \Illuminate\Support\Facades\Storage::disk(config('flowcash.uploads.disk'));
            $mime = $disk->mimeType($company->logo_path) ?: 'image/png';

            return 'data:'.$mime.';base64,'.base64_encode($disk->get($company->logo_path));
        } catch (\Throwable) {
            return null;
        }
    }

    private function applyTotals(Invoice $invoice, array $items, ?string $discountType, $discountValue): void
    {
        $calc = $this->calculator->calculate($items, $discountType, $discountValue);
        $invoice->forceFill([
            'discount_type' => $discountType,
            'discount_value' => Money::str($discountValue ?: '0'),
            'subtotal' => $calc['subtotal'],
            'discount_total' => $calc['discount_total'],
            'tax_total' => $calc['tax_total'],
            'total' => $calc['total'],
            'amount_paid' => '0.00',
            'balance_due' => $calc['total'],
        ]);
    }

    private function syncItems(Invoice $invoice, array $items, ?string $discountType, $discountValue): void
    {
        $calc = $this->calculator->calculate($items, $discountType, $discountValue);
        $invoice->items()->delete();
        foreach ($calc['items'] as $line) {
            $item = new InvoiceItem;
            $item->forceFill($line + ['invoice_id' => $invoice->id])->save();
        }
        $invoice->load('items');
    }

    private function notifyPayment(Invoice $invoice, InvoicePayment $payment): void
    {
        try {
            $targets = app(NotificationTargets::class);
            $targets->send(
                $targets->withPermission($invoice->company_id, 'invoices.view'),
                InvoicePaymentReceived::fromPayment($invoice->loadMissing('customer'), $payment),
            );
        } catch (\Throwable $e) {
            Log::warning('Payment notification failed', ['error' => $e->getMessage()]);
        }
    }
}


