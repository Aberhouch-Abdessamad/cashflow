<?php

namespace Tests\Feature;

use App\Models\FinancialAccount;
use App\Models\Transaction;
use Tests\TestCase;

class TransferTest extends TestCase
{
    public function test_transfer_moves_money_atomically(): void
    {
        [$company, $owner] = $this->createCompany();
        $from = $this->account($company, '500.00');
        $to = $this->account($company, '0.00');

        $this->as($owner, $company)->postJson('/api/v1/transfers', [
            'from_account_id' => $from->id, 'to_account_id' => $to->id, 'amount' => '123.45', 'date' => now()->toDateString(),
        ])->assertCreated();

        $this->assertSame('376.55', (string) FinancialAccount::query()->withoutGlobalScopes()->find($from->id)->current_balance);
        $this->assertSame('123.45', (string) FinancialAccount::query()->withoutGlobalScopes()->find($to->id)->current_balance);
        $this->assertSame(2, Transaction::query()->withoutGlobalScopes()->where('type', 'transfer')->count());
    }

    public function test_failed_transfer_leaves_no_partial_state(): void
    {
        [$company, $owner] = $this->createCompany();
        $from = $this->account($company, '50.00', 'cash');
        $to = $this->account($company, '0.00');

        $this->as($owner, $company)->postJson('/api/v1/transfers', [
            'from_account_id' => $from->id, 'to_account_id' => $to->id, 'amount' => '80.00', 'date' => now()->toDateString(),
        ])->assertStatus(422);

        $this->assertSame('50.00', (string) FinancialAccount::query()->withoutGlobalScopes()->find($from->id)->current_balance);
        $this->assertSame('0.00', (string) FinancialAccount::query()->withoutGlobalScopes()->find($to->id)->current_balance);
        $this->assertDatabaseCount('transfers', 0);
        $this->assertSame(0, Transaction::query()->withoutGlobalScopes()->count());
    }

    public function test_cannot_transfer_to_same_account(): void
    {
        [$company, $owner] = $this->createCompany();
        $a = $this->account($company, '50.00');

        $this->as($owner, $company)->postJson('/api/v1/transfers', [
            'from_account_id' => $a->id, 'to_account_id' => $a->id, 'amount' => '10.00', 'date' => now()->toDateString(),
        ])->assertStatus(422)->assertJsonValidationErrors('to_account_id');
    }

    public function test_reversing_a_transfer_restores_both_accounts(): void
    {
        [$company, $owner] = $this->createCompany();
        $from = $this->account($company, '500.00');
        $to = $this->account($company, '0.00');

        $id = $this->as($owner, $company)->postJson('/api/v1/transfers', [
            'from_account_id' => $from->id, 'to_account_id' => $to->id, 'amount' => '200.00', 'date' => now()->toDateString(),
        ])->json('data.id');

        $this->as($owner, $company)->postJson("/api/v1/transfers/{$id}/reverse", ['reason' => 'Wrong account'])->assertOk();

        $this->assertSame('500.00', (string) FinancialAccount::query()->withoutGlobalScopes()->find($from->id)->current_balance);
        $this->assertSame('0.00', (string) FinancialAccount::query()->withoutGlobalScopes()->find($to->id)->current_balance);
    }

    public function test_reconciliation_with_adjustment(): void
    {
        [$company, $owner] = $this->createCompany();
        $acc = $this->account($company, '1000.00');

        $this->as($owner, $company)->postJson("/api/v1/accounts/{$acc->id}/reconcile", [
            'statement_date' => now()->toDateString(), 'statement_balance' => '987.65', 'create_adjustment' => true,
        ])->assertCreated()->assertJsonPath('data.status', 'adjusted')->assertJsonPath('data.difference', '-12.35');

        $this->assertSame('987.65', (string) FinancialAccount::query()->withoutGlobalScopes()->find($acc->id)->current_balance);
    }
}
