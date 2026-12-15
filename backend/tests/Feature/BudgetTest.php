<?php

namespace Tests\Feature;

use App\Models\Category;
use App\Notifications\BudgetAlert;
use App\Services\LedgerService;
use Illuminate\Support\Facades\Notification;
use Tests\TestCase;

class BudgetTest extends TestCase
{
    public function test_utilization_uses_actual_expenses_in_period_and_category(): void
    {
        [$company, $owner] = $this->createCompany();
        $account = $this->account($company, '5000.00');
        [$marketing, $rent] = $this->inCompany($company, fn () => [
            Category::query()->where('name', 'Marketing')->value('id'),
            Category::query()->where('name', 'Rent')->value('id'),
        ]);

        $budgetId = $this->as($owner, $company)->postJson('/api/v1/budgets', [
            'name' => 'Marketing', 'period_type' => 'monthly', 'period' => now()->format('Y-m'),
            'category_id' => $marketing, 'amount' => '1000.00', 'alert_threshold' => 80,
        ])->assertCreated()->json('data.0.id');

        $ledger = app(LedgerService::class);
        $this->inCompany($company, function () use ($ledger, $account, $marketing, $rent) {
            $ledger->post($account, 'expense', 'out', '300.00', ['category_id' => $marketing]);
            $ledger->post($account, 'expense', 'out', '999.00', ['category_id' => $rent]); // other category
            $ledger->post($account, 'expense', 'out', '400.00', ['category_id' => $marketing, 'date' => now()->subMonths(2)->toDateString()]); // other period
        });

        $this->as($owner, $company)->getJson("/api/v1/budgets/{$budgetId}")
            ->assertOk()
            ->assertJsonPath('data.spent', '300.00')
            ->assertJsonPath('data.remaining', '700.00')
            ->assertJsonPath('data.utilization_percent', '30.00')
            ->assertJsonPath('data.status', 'on_track');
    }

    public function test_threshold_and_exceeded_alerts_fire_once(): void
    {
        [$company, $owner] = $this->createCompany();
        $account = $this->account($company, '5000.00');
        $cat = $this->inCompany($company, fn () => Category::query()->where('name', 'Software')->value('id'));

        $this->as($owner, $company)->postJson('/api/v1/budgets', [
            'name' => 'Software', 'period_type' => 'monthly', 'period' => now()->format('Y-m'), 'category_id' => $cat, 'amount' => '100.00',
        ])->assertCreated();

        foreach (['85.00', '20.00', '5.00'] as $amt) {
            $this->as($owner, $company)->postJson('/api/v1/transactions', [
                'type' => 'expense', 'financial_account_id' => $account->id, 'category_id' => $cat, 'amount' => $amt, 'date' => now()->toDateString(),
            ])->assertCreated();
        }

        Notification::assertSentToTimes($owner, BudgetAlert::class, 2); // threshold + exceeded, never repeated
        $this->assertDatabaseCount('budget_alerts', 2);
    }

    public function test_hard_limit_blocks_expense_processing(): void
    {
        [$company, $owner] = $this->createCompany();
        $employee = $this->addMember($company, 'employee');
        $account = $this->account($company, '5000.00');
        $cat = $this->inCompany($company, fn () => Category::query()->where('name', 'Travel')->value('id'));

        $this->as($owner, $company)->postJson('/api/v1/budgets', [
            'name' => 'Travel cap', 'period_type' => 'monthly', 'period' => now()->format('Y-m'), 'category_id' => $cat,
            'amount' => '100.00', 'hard_limit' => true,
        ])->assertCreated();

        $id = $this->as($employee, $company)->postJson('/api/v1/expenses', [
            'title' => 'Flight', 'amount' => '150.00', 'expense_date' => now()->toDateString(), 'category_id' => $cat,
        ])->json('data.id');
        $this->as($owner, $company)->postJson("/api/v1/expenses/{$id}/approve")->assertOk();

        $this->as($owner, $company)->postJson("/api/v1/expenses/{$id}/process", [
            'financial_account_id' => $account->id, 'payment_date' => now()->toDateString(),
        ])->assertStatus(422)->assertJsonValidationErrors('amount');
    }

    public function test_monthly_budget_can_be_repeated(): void
    {
        [$company, $owner] = $this->createCompany();

        $this->as($owner, $company)->postJson('/api/v1/budgets', [
            'name' => 'Ops', 'period_type' => 'monthly', 'period' => '2027-01', 'amount' => '500.00', 'repeat_months' => 3,
        ])->assertCreated()->assertJsonCount(3, 'data')
            ->assertJsonPath('data.2.start_date', '2027-03-01')
            ->assertJsonPath('data.2.end_date', '2027-03-31');
    }
}
