<?php

namespace Tests\Feature;

use App\Models\FinancialAccount;
use App\Models\Transaction;
use App\Services\LedgerService;
use Tests\TestCase;

class TransactionTest extends TestCase
{
    public function test_income_and_expense_update_balance_exactly(): void
    {
        [$company, $owner] = $this->createCompany();
        $account = $this->account($company, '100.10');

        $this->as($owner, $company)->postJson('/api/v1/transactions', [
            'type' => 'income', 'financial_account_id' => $account->id, 'amount' => '0.20', 'date' => now()->toDateString(),
        ])->assertCreated()->assertJsonPath('data.balance_after', '100.30');

        $this->as($owner, $company)->postJson('/api/v1/transactions', [
            'type' => 'expense', 'financial_account_id' => $account->id, 'amount' => '50.15', 'date' => now()->toDateString(),
        ])->assertCreated()->assertJsonPath('data.balance_after', '50.15');

        $this->assertSame('50.15', (string) FinancialAccount::query()->withoutGlobalScopes()->find($account->id)->current_balance);
    }

    public function test_cash_account_cannot_go_negative(): void
    {
        [$company, $owner] = $this->createCompany();
        $cash = $this->account($company, '20.00', 'cash');

        $this->as($owner, $company)->postJson('/api/v1/transactions', [
            'type' => 'expense', 'financial_account_id' => $cash->id, 'amount' => '20.01', 'date' => now()->toDateString(),
        ])->assertStatus(422)->assertJsonValidationErrors('amount');
    }

    public function test_amount_validation(): void
    {
        [$company, $owner] = $this->createCompany();
        $account = $this->account($company);

        foreach (['0', '-5', '10.123', 'abc'] as $bad) {
            $this->as($owner, $company)->postJson('/api/v1/transactions', [
                'type' => 'income', 'financial_account_id' => $account->id, 'amount' => $bad, 'date' => now()->toDateString(),
            ])->assertStatus(422)->assertJsonValidationErrors('amount');
        }
    }

    public function test_reversal_restores_balance_and_preserves_history(): void
    {
        [$company, $owner] = $this->createCompany();
        $account = $this->account($company, '1000.00');

        $id = $this->as($owner, $company)->postJson('/api/v1/transactions', [
            'type' => 'expense', 'financial_account_id' => $account->id, 'amount' => '250.00', 'date' => now()->toDateString(),
        ])->json('data.id');

        $this->as($owner, $company)->postJson("/api/v1/transactions/{$id}/reverse", ['reason' => 'Entered twice'])
            ->assertOk()->assertJsonPath('data.status', 'reversed');

        $this->assertSame('1000.00', (string) FinancialAccount::query()->withoutGlobalScopes()->find($account->id)->current_balance);
        $this->assertSame(2, Transaction::query()->withoutGlobalScopes()->where('financial_account_id', $account->id)->count());

        // A second reversal is rejected
        $this->as($owner, $company)->postJson("/api/v1/transactions/{$id}/reverse", ['reason' => 'again'])->assertStatus(409);
    }

    public function test_posted_transactions_cannot_be_edited_or_deleted(): void
    {
        [$company] = $this->createCompany();
        $account = $this->account($company);
        $tx = $this->inCompany($company, fn () => app(LedgerService::class)->post($account, 'income', 'in', '10.00'));

        $this->expectException(\LogicException::class);
        $tx->forceFill(['amount' => '999.00'])->save();
    }

    public function test_balance_integrity_matches_ledger(): void
    {
        [$company] = $this->createCompany();
        $account = $this->account($company, '10.00');
        $ledger = app(LedgerService::class);

        $this->inCompany($company, function () use ($ledger, $account) {
            foreach (['1.10', '2.20', '3.30'] as $amt) {
                $ledger->post($account, 'income', 'in', $amt);
            }
            $ledger->post($account, 'expense', 'out', '0.60');
        });

        $fresh = FinancialAccount::query()->withoutGlobalScopes()->find($account->id);
        $this->assertSame('16.00', (string) $fresh->current_balance);
        $this->assertSame('16.00', $ledger->computedBalance($fresh));
    }

    public function test_filters_and_pagination(): void
    {
        [$company, $owner] = $this->createCompany();
        $account = $this->account($company, '1000.00');
        $ledger = app(LedgerService::class);
        $this->inCompany($company, function () use ($ledger, $account) {
            for ($i = 1; $i <= 25; $i++) {
                $ledger->post($account, 'income', 'in', '1.00', ['description' => $i === 7 ? 'Special receipt' : 'Receipt '.$i]);
            }
            $ledger->post($account, 'expense', 'out', '5.00');
        });

        $res = $this->as($owner, $company)->getJson('/api/v1/transactions?per_page=10&type=income')->assertOk();
        $this->assertCount(10, $res->json('data'));
        $this->assertSame(25, $res->json('meta.total'));
        $this->assertSame('25.00', $res->json('meta.summary.income'));

        $this->as($owner, $company)->getJson('/api/v1/transactions?search=Special')->assertOk()->assertJsonCount(1, 'data');
    }
}
