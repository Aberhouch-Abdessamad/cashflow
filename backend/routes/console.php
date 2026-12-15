<?php

use Illuminate\Support\Facades\Schedule;

// Run with: php artisan schedule:work (dev) or a cron entry: * * * * * php artisan schedule:run
Schedule::command('flowcash:run-recurring')->hourly()->withoutOverlapping()->onOneServer();
Schedule::command('flowcash:mark-overdue-invoices')->dailyAt('01:00')->withoutOverlapping()->onOneServer();
Schedule::command('flowcash:check-budgets')->dailyAt('02:00')->withoutOverlapping()->onOneServer();
Schedule::command('flowcash:expire-subscriptions')->dailyAt('00:30')->withoutOverlapping()->onOneServer();
Schedule::command('flowcash:verify-balances')->dailyAt('03:00')->withoutOverlapping()->onOneServer();
Schedule::command('sanctum:prune-expired --hours=24')->daily();
