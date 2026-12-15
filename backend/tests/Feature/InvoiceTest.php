<?php

namespace Tests\Feature;

use App\Models\Customer;
use App\Models\FinancialAccount;
use App\Models\Invoice;
use Tests\TestCase;

class InvoiceTest extends TestCase
{
    private function setUpInvoice(): array
    {
        [$company, $owner] = $this->createCompany();
        $customer = $this->inCompany($company, fn () => Customer::query()->create(['name' => 'Client', 'email' => 'c@example.com', 'is_active' => true]));
        $account = $this->account($company, '0.00');

        $id = $this->as($owner, $company)->postJson('/api/v1/invoices', [
            'customer_id' => $customer->id,
            'issue_date' => now()->toDateString(),
            'due_date' => now()->addDays(30)->toDateString(),
            'items' => [
                ['description' => 'Consulting', 'quantity' => '10', 'unit_price' => '100.00', 'tax_rate' => '20'],
            ],
            // Client-supplied totals must be ignored
            'total' => '1.00',
            'subtotal' => '1.00',
        ])->assertCreated()->json('data.id');

        return [$company, $owner, $account, $id];
    }

    public function test_totals_are_computed_server_side_and_numbering_is_sequential(): void
    {
        [$company, $owner, , $id] = $this->setUpInvoice();

        $this->as($owner, $company)->getJson("/api/v1/invoices/{$id}")
            ->assertOk()
            ->assertJsonPath('data.subtotal', '1000.00')
            ->assertJsonPath('data.tax_total', '200.00')
            ->assertJsonPath('data.total', '1200.00')
            ->assertJsonPath('data.balance_due', '1200.00')
            ->assertJsonPath('data.number', 'INV-00001')
            ->assertJsonPath('data.status', 'draft');
    }

    public function test_partial_payments_and_status_lifecycle(): void
    {
        [$company, $owner, $account, $id] = $this->setUpInvoice();

        // Draft cannot be paid
        $this->as($owner, $company)->postJson("/api/v1/invoices/{$id}/payments", [
            'amount' => '100.00', 'financial_account_id' => $account->id, 'payment_date' => now()->toDateString(),
        ])->assertStatus(409);

        $this->as($owner, $company)->postJson("/api/v1/invoices/{$id}/send", ['email' => false])->assertOk()->assertJsonPath('data.status', 'sent');

        $this->as($owner, $company)->postJson("/api/v1/invoices/{$id}/payments", [
            'amount' => '500.00', 'financial_account_id' => $account->id, 'payment_date' => now()->toDateString(),
        ])->assertCreated()->assertJsonPath('data.invoice.status', 'partially_paid')->assertJsonPath('data.invoice.balance_due', '700.00');

        // Overpayment rejected
        $this->as($owner, $company)->postJson("/api/v1/invoices/{$id}/payments", [
            'amount' => '700.01', 'financial_account_id' => $account->id, 'payment_date' => now()->toDateString(),
        ])->assertStatus(422)->assertJsonValidationErrors('amount');

        $this->as($owner, $company)->postJson("/api/v1/invoices/{$id}/payments", [
            'amount' => '700.00', 'financial_account_id' => $account->id, 'payment_date' => now()->toDateString(),
        ])->assertCreated()->assertJsonPath('data.invoice.status', 'paid')->assertJsonPath('data.invoice.balance_due', '0.00');

        $this->assertSame('1200.00', (string) FinancialAccount::query()->withoutGlobalScopes()->find($account->id)->current_balance);
    }

    public function test_reversing_a_payment_reopens_the_invoice(): void
    {
        [$company, $owner, $account, $id] = $this->setUpInvoice();
        $this->as($owner, $company)->postJson("/api/v1/invoices/{$id}/send", ['email' => false]);
        $paymentId = $this->as($owner, $company)->postJson("/api/v1/invoices/{$id}/payments", [
            'amount' => '1200.00', 'financial_account_id' => $account->id, 'payment_date' => now()->toDateString(),
        ])->json('data.payment.id');

        $this->as($owner, $company)->postJson("/api/v1/invoices/{$id}/payments/{$paymentId}/reverse", ['reason' => 'Bounced'])
            ->assertOk()->assertJsonPath('data.status', 'sent')->assertJsonPath('data.balance_due', '1200.00');

        $this->assertSame('0.00', (string) FinancialAccount::query()->withoutGlobalScopes()->find($account->id)->current_balance);
    }

    public function test_only_drafts_are_editable_and_paid_invoices_cannot_be_voided(): void
    {
        [$company, $owner, $account, $id] = $this->setUpInvoice();
        $this->as($owner, $company)->postJson("/api/v1/invoices/{$id}/send", ['email' => false]);

        $this->as($owner, $company)->putJson("/api/v1/invoices/{$id}", [
            'customer_id' => Invoice::query()->withoutGlobalScopes()->find($id)->customer_id,
            'issue_date' => now()->toDateString(), 'due_date' => now()->toDateString(),
            'items' => [['description' => 'X', 'quantity' => '1', 'unit_price' => '1.00']],
        ])->assertStatus(403);

        $this->as($owner, $company)->postJson("/api/v1/invoices/{$id}/payments", [
            'amount' => '10.00', 'financial_account_id' => $account->id, 'payment_date' => now()->toDateString(),
        ]);
        $this->as($owner, $company)->postJson("/api/v1/invoices/{$id}/void", ['reason' => 'test'])->assertStatus(409);
    }

    public function test_overdue_command_marks_open_invoices(): void
    {
        [$company, $owner, , $id] = $this->setUpInvoice();
        $this->as($owner, $company)->postJson("/api/v1/invoices/{$id}/send", ['email' => false]);
        Invoice::query()->withoutGlobalScopes()->whereKey($id)->update(['due_date' => now()->subDays(3)->toDateString()]);

        $this->artisan('flowcash:mark-overdue-invoices')->assertSuccessful();

        $this->assertSame('overdue', Invoice::query()->withoutGlobalScopes()->find($id)->status);
    }

    public function test_pdf_download(): void
    {
        [$company, $owner, , $id] = $this->setUpInvoice();

        $this->as($owner, $company)->get("/api/v1/invoices/{$id}/pdf")->assertOk()->assertHeader('Content-Type', 'application/pdf');
    }
}
