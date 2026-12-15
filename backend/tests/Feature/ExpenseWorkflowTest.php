<?php

namespace Tests\Feature;

use App\Models\Expense;
use App\Models\FinancialAccount;
use App\Models\Transaction;
use App\Notifications\ExpenseApproved;
use App\Notifications\ExpenseRejected;
use App\Notifications\ExpenseSubmitted;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class ExpenseWorkflowTest extends TestCase
{
    private function payload(array $extra = []): array
    {
        return array_merge([
            'title' => 'Team lunch', 'amount' => '84.50', 'expense_date' => now()->toDateString(),
        ], $extra);
    }

    public function test_full_workflow_submit_approve_process(): void
    {
        Storage::fake('local');
        [$company] = $this->createCompany();
        $employee = $this->addMember($company, 'employee');
        $manager = $this->addMember($company, 'manager');
        $accountant = $this->addMember($company, 'accountant');
        $account = $this->account($company, '1000.00');

        $id = $this->as($employee, $company)->post('/api/v1/expenses', $this->payload([
            'receipts' => [UploadedFile::fake()->image('receipt.jpg')],
        ]), ['Accept' => 'application/json'])->assertCreated()->assertJsonPath('data.status', 'pending')->json('data.id');

        Notification::assertSentTo($manager, ExpenseSubmitted::class);

        // Employee cannot approve / accountant cannot approve (no permission)
        $this->as($accountant, $company)->postJson("/api/v1/expenses/{$id}/approve")->assertStatus(403);
        // Cannot process before approval
        $this->as($accountant, $company)->postJson("/api/v1/expenses/{$id}/process", [
            'financial_account_id' => $account->id, 'payment_date' => now()->toDateString(),
        ])->assertStatus(403);

        $this->as($manager, $company)->postJson("/api/v1/expenses/{$id}/approve")->assertOk()->assertJsonPath('data.status', 'approved');
        Notification::assertSentTo($employee, ExpenseApproved::class);

        $this->as($accountant, $company)->postJson("/api/v1/expenses/{$id}/process", [
            'financial_account_id' => $account->id, 'payment_date' => now()->toDateString(),
        ])->assertOk()->assertJsonPath('data.status', 'paid');

        $this->assertSame('915.50', (string) FinancialAccount::query()->withoutGlobalScopes()->find($account->id)->current_balance);
    }

    public function test_expense_cannot_be_processed_twice(): void
    {
        [$company, $owner] = $this->createCompany();
        $employee = $this->addMember($company, 'employee');
        $account = $this->account($company, '1000.00');

        $id = $this->as($employee, $company)->postJson('/api/v1/expenses', $this->payload())->json('data.id');
        $this->as($owner, $company)->postJson("/api/v1/expenses/{$id}/approve")->assertOk();

        $body = ['financial_account_id' => $account->id, 'payment_date' => now()->toDateString()];
        $this->as($owner, $company)->postJson("/api/v1/expenses/{$id}/process", $body)->assertOk();
        $this->as($owner, $company)->postJson("/api/v1/expenses/{$id}/process", $body)->assertStatus(403);

        // Even bypassing the policy, the service refuses (row lock + status check).
        $this->expectException(\App\Exceptions\FinancialOperationException::class);
        $this->inCompany($company, fn () => app(\App\Services\ExpenseService::class)->process(
            Expense::query()->find($id), $owner, $account->id, now()->toDateString()
        ));
    }

    public function test_rejection_requires_reason_and_notifies(): void
    {
        [$company] = $this->createCompany();
        $employee = $this->addMember($company, 'employee');
        $manager = $this->addMember($company, 'manager');

        $id = $this->as($employee, $company)->postJson('/api/v1/expenses', $this->payload())->json('data.id');

        $this->as($manager, $company)->postJson("/api/v1/expenses/{$id}/reject", [])->assertStatus(422)->assertJsonValidationErrors('reason');
        $this->as($manager, $company)->postJson("/api/v1/expenses/{$id}/reject", ['reason' => 'Missing receipt'])
            ->assertOk()->assertJsonPath('data.status', 'rejected')->assertJsonPath('data.rejection_reason', 'Missing receipt');

        Notification::assertSentTo($employee, ExpenseRejected::class);
    }

    public function test_requester_cannot_approve_own_expense(): void
    {
        [$company] = $this->createCompany();
        $manager = $this->addMember($company, 'manager');

        $id = $this->as($manager, $company)->postJson('/api/v1/expenses', $this->payload())->json('data.id');
        $this->as($manager, $company)->postJson("/api/v1/expenses/{$id}/approve")->assertStatus(403);
    }

    public function test_duplicate_supplier_invoice_is_blocked(): void
    {
        [$company] = $this->createCompany();
        $employee = $this->addMember($company, 'employee');
        $body = $this->payload(['vendor_invoice_number' => 'INV-778']);

        $this->as($employee, $company)->postJson('/api/v1/expenses', $body)->assertCreated();
        $this->as($employee, $company)->postJson('/api/v1/expenses', $body)->assertStatus(409);
        $this->as($employee, $company)->postJson('/api/v1/expenses', $body + ['confirm_duplicate' => true])->assertStatus(409);
    }

    public function test_similar_expense_needs_confirmation(): void
    {
        [$company] = $this->createCompany();
        $employee = $this->addMember($company, 'employee');

        $this->as($employee, $company)->postJson('/api/v1/expenses', $this->payload())->assertCreated();
        $this->as($employee, $company)->postJson('/api/v1/expenses', $this->payload())->assertStatus(409);
        $this->as($employee, $company)->postJson('/api/v1/expenses', $this->payload(['confirm_duplicate' => true]))->assertCreated();
    }

    public function test_employee_only_sees_own_expenses(): void
    {
        [$company] = $this->createCompany();
        $a = $this->addMember($company, 'employee');
        $b = $this->addMember($company, 'employee');

        $this->as($a, $company)->postJson('/api/v1/expenses', $this->payload(['title' => 'A lunch']));
        $idB = $this->as($b, $company)->postJson('/api/v1/expenses', $this->payload(['title' => 'B taxi']))->json('data.id');

        $this->as($a, $company)->getJson('/api/v1/expenses')->assertOk()->assertJsonCount(1, 'data');
        $this->as($a, $company)->getJson("/api/v1/expenses/{$idB}")->assertStatus(403);
    }

    public function test_reversing_payment_returns_expense_to_approved(): void
    {
        [$company, $owner] = $this->createCompany();
        $employee = $this->addMember($company, 'employee');
        $account = $this->account($company, '500.00');

        $id = $this->as($employee, $company)->postJson('/api/v1/expenses', $this->payload())->json('data.id');
        $this->as($owner, $company)->postJson("/api/v1/expenses/{$id}/approve");
        $this->as($owner, $company)->postJson("/api/v1/expenses/{$id}/process", ['financial_account_id' => $account->id, 'payment_date' => now()->toDateString()]);

        $this->as($owner, $company)->postJson("/api/v1/expenses/{$id}/reverse-payment", ['reason' => 'Paid from wrong account'])
            ->assertOk()->assertJsonPath('data.status', 'approved');

        $this->assertSame('500.00', (string) FinancialAccount::query()->withoutGlobalScopes()->find($account->id)->current_balance);
        $this->assertSame(1, Transaction::query()->withoutGlobalScopes()->where('status', 'reversed')->count());
    }
}
