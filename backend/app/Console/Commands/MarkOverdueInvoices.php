<?php

namespace App\Console\Commands;

use App\Models\Invoice;
use App\Notifications\InvoiceOverdue;
use App\Services\NotificationTargets;
use Illuminate\Console\Command;

class MarkOverdueInvoices extends Command
{
    protected $signature = 'flowcash:mark-overdue-invoices';

    protected $description = 'Flag open invoices past their due date as overdue and notify once.';

    public function handle(NotificationTargets $targets): int
    {
        $count = 0;

        Invoice::query()->withoutGlobalScope('company')
            ->whereIn('status', [Invoice::SENT, Invoice::PARTIALLY_PAID])
            ->whereDate('due_date', '<', today())
            ->where('balance_due', '>', 0)
            ->with(['customer' => fn ($q) => $q->withoutGlobalScope('company')])
            ->chunkById(200, function ($invoices) use (&$count, $targets) {
                foreach ($invoices as $invoice) {
                    $updated = Invoice::query()->withoutGlobalScope('company')->whereKey($invoice->id)
                        ->whereIn('status', [Invoice::SENT, Invoice::PARTIALLY_PAID])
                        ->update(['status' => Invoice::OVERDUE]);

                    if ($updated && ! $invoice->overdue_notified_at) {
                        $targets->send(
                            $targets->withPermission($invoice->company_id, 'invoices.view'),
                            new InvoiceOverdue($invoice->id, $invoice->number, (string) $invoice->balance_due, $invoice->currency,
                                $invoice->customer?->name ?? '', $invoice->due_date->toDateString(), $invoice->company_id),
                        );
                        Invoice::query()->withoutGlobalScope('company')->whereKey($invoice->id)->update(['overdue_notified_at' => now()]);
                    }
                    $count += $updated;
                }
            });

        $this->info("{$count} invoice(s) marked overdue.");

        return self::SUCCESS;
    }
}
