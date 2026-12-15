<?php

namespace Tests\Feature;

use App\Models\FinancialAccount;
use App\Models\RecurringExecution;
use App\Models\RecurringTransaction;
use App\Models\Transaction;
use App\Services\RecurringService;
use Carbon\CarbonImmutable;
use Tests\TestCase;

class RecurringTransactionTest extends TestCase
{
    private function create(array $extra = []): array
    {
        [$company, $owner] = $this->createCompany();
        $account = $this->account($company, '1000.00');

        $id = $this->as($owner, $company)->postJson('/api/v1/recurring', array_merge([
            'name' => 'SaaS subscription', 'type' => 'expense', 'financial_account_id' => $account->id,
            'amount' => '49.99', 'frequency' => 'monthly', 'start_date' => now()->toDateString(),
        ], $extra))->assertCreated()->json('data.id');

        return [$company, $owner, $account, $id];
    }

    public function test_scheduler_posts_due_occurrence_once(): void
    {
        [, , $account, $id] = $this->create();
        $svc = app(RecurringService::class);

        $svc->runDue(CarbonImmutable::today());
        $svc->runDue(CarbonImmutable::today()); // re-run must be a no-op
        $this->artisan('flowcash:run-recurring')->assertSuccessful();

        $this->assertSame(1, Transaction::query()->withoutGlobalScopes()->where('source_type', 'recurring_transaction')->count());
        $this->assertSame('950.01', (string) FinancialAccount::query()->withoutGlobalScopes()->find($account->id)->current_balance);

        $rec = RecurringTransaction::query()->withoutGlobalScopes()->find($id);
        $this->assertSame(1, $rec->occurrences_count);
        $this->assertSame(CarbonImmutable::today()->addMonthNoOverflow()->toDateString(), $rec->next_run_date->toDateString());
    }

    public function test_catch_up_posts_each_missed_period(): void
    {
        [, , , $id] = $this->create(['frequency' => 'weekly']);
        app(RecurringService::class)->runDue(CarbonImmutable::today()->addWeeks(3));

        $this->assertSame(4, RecurringExecution::query()->where('recurring_transaction_id', $id)->where('status', 'success')->count());
    }

    public function test_pause_and_resume(): void
    {
        [$company, $owner, , $id] = $this->create();

        $this->as($owner, $company)->postJson("/api/v1/recurring/{$id}/pause")->assertOk()->assertJsonPath('data.status', 'paused');
        app(RecurringService::class)->runDue(CarbonImmutable::today());
        $this->assertSame(0, Transaction::query()->withoutGlobalScopes()->count());

        $this->as($owner, $company)->postJson("/api/v1/recurring/{$id}/resume")->assertOk()->assertJsonPath('data.status', 'active');
    }

    public function test_failure_is_recorded_and_retried(): void
    {
        [$company, $owner] = $this->createCompany();
        $cash = $this->account($company, '10.00', 'cash');

        $id = $this->as($owner, $company)->postJson('/api/v1/recurring', [
            'name' => 'Too big', 'type' => 'expense', 'financial_account_id' => $cash->id,
            'amount' => '500.00', 'frequency' => 'monthly', 'start_date' => now()->toDateString(),
        ])->json('data.id');

        $svc = app(RecurringService::class);
        $svc->runDue(CarbonImmutable::today());

        $exec = RecurringExecution::query()->where('recurring_transaction_id', $id)->first();
        $this->assertSame('failed', $exec->status);
        $this->assertSame(1, $exec->attempts);
        $this->assertSame(1, RecurringTransaction::query()->withoutGlobalScopes()->find($id)->failure_count);

        // After MAX_ATTEMPTS the schedule moves on
        $svc->runDue(CarbonImmutable::today());
        $svc->runDue(CarbonImmutable::today());
        $rec = RecurringTransaction::query()->withoutGlobalScopes()->find($id);
        $this->assertSame(CarbonImmutable::today()->addMonthNoOverflow()->toDateString(), $rec->next_run_date->toDateString());
        $this->assertSame('10.00', (string) FinancialAccount::query()->withoutGlobalScopes()->find($cash->id)->current_balance);
    }

    public function test_max_occurrences_completes_schedule(): void
    {
        [, , , $id] = $this->create(['frequency' => 'daily', 'max_occurrences' => 2]);
        app(RecurringService::class)->runDue(CarbonImmutable::today()->addDays(5));

        $rec = RecurringTransaction::query()->withoutGlobalScopes()->find($id);
        $this->assertSame('completed', $rec->status);
        $this->assertSame(2, $rec->occurrences_count);
    }
}
