<?php

namespace Tests\Feature;

use App\Models\AccountingPeriod;
use App\Models\Company;
use App\Models\JournalEntry;
use App\Models\JournalLine;
use App\Models\LedgerAccount;
use App\Services\LedgerService;
use Tests\TestCase;

class AccountingTest extends TestCase
{
    private function enable(Company $company, $owner): void
    {
        $this->as($owner, $company)->postJson('/api/v1/accounting/enable')->assertOk();
    }

    private function ledgerAccountFor(Company $company, int $financialAccountId): LedgerAccount
    {
        return LedgerAccount::query()->forCompany($company->id)->where('financial_account_id', $financialAccountId)->firstOrFail();
    }

    public function test_endpoints_require_accounting_to_be_enabled(): void
    {
        [$company, $owner] = $this->createCompany();
        $this->as($owner, $company)->getJson('/api/v1/accounting/accounts')->assertStatus(409);
        $this->as($owner, $company)->getJson('/api/v1/accounting/status')->assertOk()->assertJsonPath('data.enabled', false);
    }

    public function test_enabling_backfills_opening_balances_and_existing_transactions(): void
    {
        [$company, $owner] = $this->createCompany();
        $bank = $this->account($company, '1000.00');
        $this->inCompany($company, fn () => app(LedgerService::class)->post($bank, 'income', 'in', '250.00'));
        $this->inCompany($company, fn () => app(LedgerService::class)->post($bank, 'expense', 'out', '40.10'));

        $this->enable($company, $owner);

        // opening balance + 2 transactions
        $this->assertSame(3, JournalEntry::query()->forCompany($company->id)->where('status', 'posted')->count());

        $tb = $this->as($owner, $company)->getJson('/api/v1/accounting/reports/trial-balance')->assertOk()->json('data');
        $this->assertTrue($tb['balanced']);
        $this->assertSame($tb['totals']['debit'], $tb['totals']['credit']);

        $bs = $this->as($owner, $company)->getJson('/api/v1/accounting/reports/balance-sheet')->assertOk()->json('data');
        $this->assertTrue($bs['balanced']);
        $this->assertSame('1209.90', $bs['assets']['total']);

        // Running enable again creates nothing new.
        $this->enable($company, $owner);
        $this->assertSame(3, JournalEntry::query()->forCompany($company->id)->count());
    }

    public function test_new_transactions_are_journalised_and_balanced(): void
    {
        [$company, $owner] = $this->createCompany();
        $bank = $this->account($company, '500.00');
        $this->enable($company, $owner);

        $this->as($owner, $company)->postJson('/api/v1/transactions', [
            'type' => 'expense', 'financial_account_id' => $bank->id, 'amount' => '120.00', 'date' => now()->toDateString(),
        ])->assertCreated();

        $entry = JournalEntry::query()->forCompany($company->id)->where('origin', 'transaction')->latest('id')->firstOrFail();
        $this->assertSame('posted', $entry->status);
        $this->assertSame('120.00', (string) $entry->total);

        $lines = JournalLine::query()->withoutGlobalScopes()->where('journal_entry_id', $entry->id)->get();
        $this->assertCount(2, $lines);
        $bankLine = $lines->firstWhere('ledger_account_id', $this->ledgerAccountFor($company, $bank->id)->id);
        $this->assertSame('120.00', (string) $bankLine->credit);
        $this->assertSame('0.00', (string) $bankLine->debit);
        $this->assertSame('120.00', (string) $lines->where('ledger_account_id', '!=', $bankLine->ledger_account_id)->first()->debit);
    }

    public function test_manual_entry_must_balance(): void
    {
        [$company, $owner] = $this->createCompany();
        $this->account($company, '0.00');
        $this->enable($company, $owner);
        [$a, $b] = LedgerAccount::query()->forCompany($company->id)->orderBy('code')->take(2)->get()->all();

        $this->as($owner, $company)->postJson('/api/v1/accounting/journals', [
            'date' => now()->toDateString(),
            'lines' => [
                ['ledger_account_id' => $a->id, 'debit' => '100.00'],
                ['ledger_account_id' => $b->id, 'credit' => '99.99'],
            ],
        ])->assertStatus(422)->assertJsonValidationErrors('lines');

        $this->as($owner, $company)->postJson('/api/v1/accounting/journals', [
            'date' => now()->toDateString(),
            'lines' => [
                ['ledger_account_id' => $a->id, 'debit' => '100.00', 'credit' => '100.00'],
                ['ledger_account_id' => $b->id, 'credit' => '100.00'],
            ],
        ])->assertStatus(422);
    }

    public function test_post_reverse_and_immutability(): void
    {
        [$company, $owner] = $this->createCompany();
        $this->account($company, '0.00');
        $this->enable($company, $owner);
        $expense = LedgerAccount::query()->forCompany($company->id)->where('subtype', 'default_expense')->firstOrFail();
        $equity = LedgerAccount::query()->forCompany($company->id)->where('subtype', 'opening_balance')->firstOrFail();

        $id = $this->as($owner, $company)->postJson('/api/v1/accounting/journals', [
            'date' => now()->toDateString(),
            'memo' => 'Accrued rent',
            'post' => true,
            'lines' => [
                ['ledger_account_id' => $expense->id, 'debit' => '300.00'],
                ['ledger_account_id' => $equity->id, 'credit' => '300.00'],
            ],
        ])->assertCreated()->assertJsonPath('data.status', 'posted')->json('data.id');

        // Posted entries cannot be edited through the API or the model.
        $this->as($owner, $company)->putJson("/api/v1/accounting/journals/{$id}", [
            'date' => now()->toDateString(),
            'lines' => [
                ['ledger_account_id' => $expense->id, 'debit' => '1.00'],
                ['ledger_account_id' => $equity->id, 'credit' => '1.00'],
            ],
        ])->assertStatus(409);

        $entry = JournalEntry::query()->withoutGlobalScopes()->findOrFail($id);
        try {
            $entry->forceFill(['memo' => 'changed'])->save();
            $this->fail('Posted entry was edited');
        } catch (\LogicException) {
        }

        $this->as($owner, $company)->postJson("/api/v1/accounting/journals/{$id}/reverse", ['reason' => 'Booked in error'])->assertOk();
        $this->assertSame('reversed', JournalEntry::query()->withoutGlobalScopes()->find($id)->status);
        $this->as($owner, $company)->postJson("/api/v1/accounting/journals/{$id}/reverse", ['reason' => 'again'])->assertStatus(409);

        $tb = $this->as($owner, $company)->getJson('/api/v1/accounting/reports/trial-balance')->json('data');
        $this->assertTrue($tb['balanced']);
    }

    public function test_transaction_journals_cannot_be_reversed_directly(): void
    {
        [$company, $owner] = $this->createCompany();
        $bank = $this->account($company, '100.00');
        $this->enable($company, $owner);
        $entry = JournalEntry::query()->forCompany($company->id)->where('origin', 'opening_balance')->firstOrFail();

        $this->as($owner, $company)->postJson("/api/v1/accounting/journals/{$entry->id}/reverse", ['reason' => 'test'])->assertStatus(409);
    }

    public function test_reversing_a_transaction_reverses_its_journal(): void
    {
        [$company, $owner] = $this->createCompany();
        $bank = $this->account($company, '1000.00');
        $this->enable($company, $owner);

        $txId = $this->as($owner, $company)->postJson('/api/v1/transactions', [
            'type' => 'income', 'financial_account_id' => $bank->id, 'amount' => '75.00', 'date' => now()->toDateString(),
        ])->json('data.id');
        $this->as($owner, $company)->postJson("/api/v1/transactions/{$txId}/reverse", ['reason' => 'Duplicate'])->assertOk();

        $original = JournalEntry::query()->forCompany($company->id)->where('source_id', $txId)->where('origin', 'transaction')->firstOrFail();
        $this->assertSame('reversed', $original->status);
        $this->assertNotNull($original->reversed_by_id);

        $gl = $this->as($owner, $company)->getJson('/api/v1/accounting/reports/general-ledger/'.$this->ledgerAccountFor($company, $bank->id)->id)->json('data');
        $this->assertSame('1000.00', $gl['closing_balance']);
    }

    public function test_closed_period_blocks_postings_and_reopen_requires_permission(): void
    {
        [$company, $owner] = $this->createCompany();
        $bank = $this->account($company, '1000.00');
        $this->enable($company, $owner);

        // Close every period up to and including the current one, in order.
        $periods = AccountingPeriod::query()->forCompany($company->id)->whereDate('start_date', '<=', now()->toDateString())->orderBy('start_date')->get();
        foreach ($periods as $p) {
            $this->as($owner, $company)->postJson("/api/v1/accounting/periods/{$p->id}/close")->assertOk();
        }

        $this->as($owner, $company)->postJson('/api/v1/transactions', [
            'type' => 'income', 'financial_account_id' => $bank->id, 'amount' => '10.00', 'date' => now()->toDateString(),
        ])->assertStatus(422)->assertJsonValidationErrors('date');
        $this->assertSame('1000.00', (string) $bank->fresh()->current_balance);

        $accountant = $this->addMember($company, 'accountant');
        $current = $periods->last();
        $this->as($accountant, $company)->postJson("/api/v1/accounting/periods/{$current->id}/reopen", ['reason' => 'Late invoice'])->assertForbidden();
        $this->as($owner, $company)->postJson("/api/v1/accounting/periods/{$current->id}/reopen", ['reason' => 'Late invoice'])->assertOk();

        $this->as($owner, $company)->postJson('/api/v1/transactions', [
            'type' => 'income', 'financial_account_id' => $bank->id, 'amount' => '10.00', 'date' => now()->toDateString(),
        ])->assertCreated();
    }

    public function test_viewer_can_read_but_not_post(): void
    {
        [$company, $owner] = $this->createCompany();
        $this->account($company, '0.00');
        $this->enable($company, $owner);
        $viewer = $this->addMember($company, 'viewer');
        [$a, $b] = LedgerAccount::query()->forCompany($company->id)->orderBy('code')->take(2)->get()->all();

        $this->as($viewer, $company)->getJson('/api/v1/accounting/journals')->assertOk();
        $this->as($viewer, $company)->postJson('/api/v1/accounting/journals', [
            'date' => now()->toDateString(),
            'lines' => [['ledger_account_id' => $a->id, 'debit' => '1.00'], ['ledger_account_id' => $b->id, 'credit' => '1.00']],
        ])->assertForbidden();
    }

    public function test_journals_are_isolated_between_companies(): void
    {
        [$a, $ownerA] = $this->createCompany('A');
        [$b, $ownerB] = $this->createCompany('B');
        $this->account($a, '500.00');
        $this->account($b, '700.00');
        $this->enable($a, $ownerA);
        $this->enable($b, $ownerB);

        $entryB = JournalEntry::query()->forCompany($b->id)->firstOrFail();
        $this->as($ownerA, $a)->getJson("/api/v1/accounting/journals/{$entryB->id}")->assertNotFound();
        $ids = collect($this->as($ownerA, $a)->getJson('/api/v1/accounting/journals')->json('data'))->pluck('id');
        $this->assertNotContains($entryB->id, $ids);

        $accountB = LedgerAccount::query()->forCompany($b->id)->firstOrFail();
        $this->as($ownerA, $a)->postJson('/api/v1/accounting/journals', [
            'date' => now()->toDateString(),
            'lines' => [['ledger_account_id' => $accountB->id, 'debit' => '1.00'], ['ledger_account_id' => $accountB->id, 'credit' => '1.00']],
        ])->assertStatus(422);
    }
}
