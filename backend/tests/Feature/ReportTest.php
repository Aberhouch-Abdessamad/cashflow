<?php

namespace Tests\Feature;

use App\Models\Category;
use App\Services\LedgerService;
use Tests\TestCase;

class ReportTest extends TestCase
{
    public function test_profit_and_loss_excludes_transfers_and_reversed_entries(): void
    {
        [$company, $owner] = $this->createCompany();
        $a = $this->account($company, '1000.00');
        $b = $this->account($company, '0.00');
        $ledger = app(LedgerService::class);

        $this->inCompany($company, function () use ($ledger, $a, $b) {
            $sales = Category::query()->where('name', 'Sales')->value('id');
            $rent = Category::query()->where('name', 'Rent')->value('id');
            $ledger->post($a, 'income', 'in', '1500.00', ['category_id' => $sales]);
            $ledger->post($a, 'expense', 'out', '600.00', ['category_id' => $rent]);
            $wrong = $ledger->post($a, 'expense', 'out', '99.99', ['category_id' => $rent]);
            $ledger->reverse($wrong, 'mistake');
            app(\App\Services\TransferService::class)->transfer($a->id, $b->id, '200.00', now()->toDateString());
        });

        $res = $this->as($owner, $company)->getJson('/api/v1/reports/profit-loss?from='.now()->startOfMonth()->toDateString().'&to='.now()->toDateString())
            ->assertOk();

        $this->assertSame('1500.00', $res->json('data.summary.Total income'));
        $this->assertSame('600.00', $res->json('data.summary.Total expenses'));
        $this->assertSame('900.00', $res->json('data.summary.Net profit'));
    }

    public function test_cash_flow_closing_matches_balances(): void
    {
        [$company, $owner] = $this->createCompany();
        $a = $this->account($company, '1000.00');
        $this->inCompany($company, fn () => app(LedgerService::class)->post($a, 'expense', 'out', '250.50'));

        $res = $this->as($owner, $company)->getJson('/api/v1/cash-flow?from='.now()->subMonths(2)->startOfMonth()->toDateString().'&to='.now()->toDateString())->assertOk();

        // Default "Cash" account (0.00) + this account
        $this->assertSame('749.50', $res->json('data.closing_balance'));
    }

    public function test_exports(): void
    {
        [$company, $owner] = $this->createCompany();

        foreach (['profit-loss', 'receivables', 'tax-summary'] as $type) {
            $this->as($owner, $company)->get("/api/v1/reports/{$type}/export?format=pdf")->assertOk()->assertHeader('Content-Type', 'application/pdf');
            $this->as($owner, $company)->get("/api/v1/reports/{$type}/export?format=xlsx")->assertOk();
        }
    }

    public function test_all_reports_render(): void
    {
        [$company, $owner] = $this->createCompany();
        foreach (array_keys(\App\Services\ReportService::TYPES) as $type) {
            $this->as($owner, $company)->getJson("/api/v1/reports/{$type}")->assertOk()->assertJsonStructure(['data' => ['title', 'summary', 'tables']]);
        }
        $this->as($owner, $company)->getJson('/api/v1/reports/unknown')->assertStatus(404);
    }
}
