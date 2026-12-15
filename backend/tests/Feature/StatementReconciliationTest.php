<?php

namespace Tests\Feature;

use App\Models\BankStatementLine;
use App\Services\LedgerService;
use Illuminate\Http\UploadedFile;
use Tests\TestCase;

class StatementReconciliationTest extends TestCase
{
    private const CSV = "Date,Description,Amount\n2026-03-02,Client payment ACME,500.00\n2026-03-05,Office rent,-1200.00\n2026-03-09,Coffee,-4.50\n";
    private const MAPPING = ['has_header' => true, 'date' => 0, 'description' => 1, 'amount' => 2, 'date_format' => 'Y-m-d'];

    private function setUpAccount(): array
    {
        [$company, $owner] = $this->createCompany();
        $account = $this->account($company, '2000.00');
        $ledger = app(LedgerService::class);
        $txs = $this->inCompany($company, fn () => [
            $ledger->post($account, 'income', 'in', '500.00', ['date' => '2026-03-01', 'description' => 'ACME invoice']),
            $ledger->post($account, 'expense', 'out', '1200.00', ['date' => '2026-03-05', 'description' => 'Rent March']),
            $ledger->post($account, 'expense', 'out', '4.50', ['date' => '2026-03-10', 'description' => 'Coffee']),
        ]);

        $statementId = $this->as($owner, $company)->postJson("/api/v1/accounts/{$account->id}/statements", [
            'period_start' => '2026-03-01', 'period_end' => '2026-03-31', 'opening_balance' => '2000.00', 'closing_balance' => '1295.50',
        ])->assertCreated()->json('data.id');

        return [$company, $owner, $account, $statementId, $txs];
    }

    private function import($company, $owner, int $statementId, string $csv = self::CSV)
    {
        return $this->as($owner, $company)->post("/api/v1/statements/{$statementId}/import", [
            'file' => UploadedFile::fake()->createWithContent('march.csv', $csv),
            'mapping' => self::MAPPING,
        ]);
    }

    public function test_import_detects_duplicates_and_reports_bad_rows(): void
    {
        [$company, $owner, , $statementId] = $this->setUpAccount();

        $this->import($company, $owner, $statementId)->assertCreated()->assertJsonPath('data.rows_imported', 3);
        // Same file again: nothing new.
        $this->import($company, $owner, $statementId)->assertCreated()->assertJsonPath('data.rows_imported', 0)->assertJsonPath('data.rows_duplicate', 3);

        $bad = "Date,Description,Amount\nnot-a-date,X,1.00\n2026-03-12,Bank fee,abc\n";
        $res = $this->import($company, $owner, $statementId, $bad)->assertCreated();
        $this->assertSame(2, $res->json('data.rows_failed'));
    }

    public function test_auto_match_then_complete(): void
    {
        [$company, $owner, $account, $statementId] = $this->setUpAccount();
        $this->import($company, $owner, $statementId);

        $this->as($owner, $company)->postJson("/api/v1/statements/{$statementId}/auto-match")->assertOk()->assertJsonPath('data.matched', 3);

        $summary = $this->as($owner, $company)->getJson("/api/v1/statements/{$statementId}")->json('data.summary');
        $this->assertSame('0.00', $summary['difference']);
        $this->assertTrue($summary['can_complete']);

        $this->as($owner, $company)->postJson("/api/v1/statements/{$statementId}/complete")->assertOk()->assertJsonPath('data.status', 'completed');
        $this->assertSame('2026-03-31', $account->fresh()->last_reconciled_at->toDateString());

        // Completed statements are read-only.
        $line = BankStatementLine::query()->withoutGlobalScopes()->where('bank_statement_id', $statementId)->first();
        $this->as($owner, $company)->postJson("/api/v1/statement-lines/{$line->id}/unmatch")->assertStatus(409);
    }

    public function test_cannot_complete_with_a_difference(): void
    {
        [$company, $owner, , $statementId] = $this->setUpAccount();
        $this->import($company, $owner, $statementId, "Date,Description,Amount\n2026-03-02,Client payment ACME,500.00\n");
        $this->as($owner, $company)->postJson("/api/v1/statements/{$statementId}/auto-match");

        $this->as($owner, $company)->postJson("/api/v1/statements/{$statementId}/complete")->assertStatus(422);
    }

    public function test_manual_match_requires_equal_amounts_and_one_to_one(): void
    {
        [$company, $owner, , $statementId, $txs] = $this->setUpAccount();
        $this->import($company, $owner, $statementId);
        $lines = BankStatementLine::query()->withoutGlobalScopes()->where('bank_statement_id', $statementId)->orderBy('date')->get();

        // 500.00 line against the 1200.00 transaction
        $this->as($owner, $company)->postJson("/api/v1/statement-lines/{$lines[0]->id}/match", ['transaction_id' => $txs[1]->id])->assertStatus(422);
        $this->as($owner, $company)->postJson("/api/v1/statement-lines/{$lines[0]->id}/match", ['transaction_id' => $txs[0]->id])->assertOk();
        // Same transaction cannot clear a second line.
        $this->as($owner, $company)->postJson("/api/v1/statement-lines/{$lines[2]->id}/match", ['transaction_id' => $txs[0]->id])->assertStatus(409);
    }

    public function test_reversing_a_transaction_in_a_completed_reconciliation_is_blocked(): void
    {
        [$company, $owner, , $statementId, $txs] = $this->setUpAccount();
        $this->import($company, $owner, $statementId);
        $this->as($owner, $company)->postJson("/api/v1/statements/{$statementId}/auto-match");
        $this->as($owner, $company)->postJson("/api/v1/statements/{$statementId}/complete")->assertOk();

        $this->as($owner, $company)->postJson("/api/v1/transactions/{$txs[2]->id}/reverse", ['reason' => 'Mistake'])->assertStatus(409);

        $this->as($owner, $company)->postJson("/api/v1/statements/{$statementId}/reopen", ['reason' => 'Correction'])->assertOk();
        $this->as($owner, $company)->postJson("/api/v1/transactions/{$txs[2]->id}/reverse", ['reason' => 'Mistake'])->assertOk();
        $this->assertSame('unmatched', BankStatementLine::query()->withoutGlobalScopes()->where('bank_statement_id', $statementId)->where('amount', '-4.50')->value('status'));
    }

    public function test_statements_are_tenant_isolated_and_permissioned(): void
    {
        [$company, $owner, , $statementId] = $this->setUpAccount();
        [$other, $otherOwner] = $this->createCompany('Other');
        $this->as($otherOwner, $other)->getJson("/api/v1/statements/{$statementId}")->assertNotFound();

        $viewer = $this->addMember($company, 'viewer');
        $this->as($viewer, $company)->getJson("/api/v1/statements/{$statementId}")->assertOk();
        $this->as($viewer, $company)->postJson("/api/v1/statements/{$statementId}/auto-match")->assertForbidden();
    }
}
