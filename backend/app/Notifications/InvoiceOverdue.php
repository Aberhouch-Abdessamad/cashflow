<?php

namespace App\Notifications;

class InvoiceOverdue extends FlowcashNotification
{
    public function __construct(public int $invoiceId, public string $invoiceNumber, public string $balance, public string $currency, public string $customerName, public string $dueDate, ?int $companyId = null)
    {
        $this->companyId = $companyId;
    }

    public static function type(): string
    {
        return 'invoice_overdue';
    }

    protected function title(): string
    {
        return "Invoice {$this->invoiceNumber} is overdue";
    }

    protected function body(): string
    {
        return "{$this->customerName} has an outstanding balance of {$this->currency} {$this->balance} that was due on {$this->dueDate}.";
    }

    protected function actionUrl(): ?string
    {
        return "/app/invoices/{$this->invoiceId}";
    }

    protected function level(): string
    {
        return 'warning';
    }
}
