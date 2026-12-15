<?php

namespace App\Console\Commands;

use App\Models\Subscription;
use Illuminate\Console\Command;

class ExpireSubscriptions extends Command
{
    protected $signature = 'flowcash:expire-subscriptions';

    protected $description = 'Expire ended trials and lapsed subscriptions.';

    public function handle(): int
    {
        $trials = Subscription::query()->where('status', 'trialing')->whereNotNull('trial_ends_at')->where('trial_ends_at', '<', now())
            ->update(['status' => 'expired', 'updated_at' => now()]);

        // Paid plans get a 7-day grace period (past_due) before expiring.
        $pastDue = Subscription::query()->where('status', 'active')->whereNotNull('ends_at')->where('ends_at', '<', now())
            ->update(['status' => 'past_due', 'updated_at' => now()]);
        $expired = Subscription::query()->where('status', 'past_due')->whereNotNull('ends_at')->where('ends_at', '<', now()->subDays(7))
            ->update(['status' => 'expired', 'updated_at' => now()]);

        $this->info("Trials expired: {$trials}; past due: {$pastDue}; expired: {$expired}.");

        return self::SUCCESS;
    }
}
