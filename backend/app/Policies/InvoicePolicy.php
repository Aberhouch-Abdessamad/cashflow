<?php

namespace App\Policies;

use App\Models\Invoice;
use App\Models\User;

class InvoicePolicy
{
    public function view(User $user, Invoice $invoice): bool
    {
        return $user->can('invoices.view');
    }

    public function update(User $user, Invoice $invoice): bool
    {
        return $invoice->isEditable() && $user->can('invoices.manage');
    }

    public function delete(User $user, Invoice $invoice): bool
    {
        return $invoice->status === Invoice::DRAFT && $user->can('invoices.manage');
    }

    public function send(User $user, Invoice $invoice): bool
    {
        return $invoice->status !== Invoice::VOID && $user->can('invoices.send');
    }

    public function void(User $user, Invoice $invoice): bool
    {
        return $invoice->status !== Invoice::VOID && $user->can('invoices.manage');
    }

    public function pay(User $user, Invoice $invoice): bool
    {
        return $invoice->isOpen() && $user->can('payments.record');
    }
}
