<?php

namespace App\Console\Commands;

use App\Models\Company;
use App\Services\BudgetService;
use Illuminate\Console\Command;

class CheckBudgets extends Command
{
    protected $signature = 'flowcash:check-budgets';

    protected $description = 'Evaluate active budgets and send utilization alerts (each level once).';

    public function handle(BudgetService $budgets): int
    {
        Company::query()->where('status', 'active')->pluck('id')->each(fn ($id) => $budgets->checkAlertsFor($id));
        $this->info('Budgets evaluated.');

        return self::SUCCESS;
    }
}
