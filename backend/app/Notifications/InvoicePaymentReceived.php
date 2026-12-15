<?php

namespace App\Notifications;

use App\Models\Invoice;
use App\Models\InvoicePayment;

class InvoicePaymentReceived extends FlowcashNotification
{
    public function __construct(public int $invoiceId, public string $invoiceNumber, public string $amount, public string $currency, public string $customerName, ?int $companyId = null)
    {
        $this->companyId = $companyId;
    }

    public static function fromPayment(Invoice $invoice, InvoicePayment $payment): self
    {
        return new self($invoice->id, $invoice->number, (string) $payment->amount, $invoice->currency, $invoice->customer?->name ?? '', $invoice->company_id);
    }

    public static function type(): string
    {
        return 'invoice_payment_received';
    }

    protected function title(): string
    {
        return "Payment received for {$this->invoiceNumber}";
    }

    protected function body(): string
    {
        return "{$this->customerName} paid {$this->currency} {$this->amount} on invoice {$this->invoiceNumber}.";
    }

    protected function actionUrl(): ?string
    {
        return "/app/invoices/{$this->invoiceId}";
    }

    protected function level(): string
    {
        return 'success';
    }
}
