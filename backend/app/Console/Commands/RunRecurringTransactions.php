<?php

namespace App\Console\Commands;

use App\Services\RecurringService;
use Carbon\CarbonImmutable;
use Illuminate\Console\Command;

class RunRecurringTransactions extends Command
{
    protected $signature = 'flowcash:run-recurring {--date= : Treat this date as "today" (YYYY-MM-DD)}';

    protected $description = 'Post all due recurring transactions (idempotent).';

    public function handle(RecurringService $service): int
    {
        $date = $this->option('date') ? CarbonImmutable::parse($this->option('date')) : CarbonImmutable::today();
        [$ok, $failed] = $service->runDue($date);
        $this->info("Recurring run for {$date->toDateString()}: {$ok} posted, {$failed} failed.");

        return self::SUCCESS;
    }
}
