<?php

namespace App\Services;

use App\Models\Company;
use App\Models\RecurringExecution;
use App\Models\RecurringTransaction;
use App\Models\Transaction;
use App\Notifications\RecurringTransactionFailed;
use App\Support\CurrentCompany;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

/**
 * Generates ledger entries from recurring templates.
 *
 * Idempotency: recurring_executions has UNIQUE(recurring_transaction_id, scheduled_for);
 * the template row is locked while a date is executed and a date that already succeeded
 * is skipped. Re-running the scheduler can therefore never double-post.
 */
class RecurringService
{
    public const MAX_ATTEMPTS = 3;
    private const MAX_CATCH_UP = 60;

    public function __construct(
        private LedgerService $ledger,
        private NotificationTargets $targets,
        private CurrentCompany $current,
        private AuditLogger $audit,
    ) {}

    /** Date of the n-th occurrence (0-based) — computed from the start date to avoid month-end drift. */
    public function occurrence(CarbonImmutable $start, string $frequency, int $n): CarbonImmutable
    {
        return match ($frequency) {
            'daily' => $start->addDays($n),
            'weekly' => $start->addWeeks($n),
            'monthly' => $start->addMonthsNoOverflow($n),
            'quarterly' => $start->addMonthsNoOverflow($n * 3),
            'yearly' => $start->addYearsNoOverflow($n),
            default => throw new \InvalidArgumentException("Unknown frequency [{$frequency}]"),
        };
    }

    /** First occurrence on or after $date (strictly after when $strict). */
    public function nextOnOrAfter(RecurringTransaction $rec, CarbonImmutable $date, bool $strict = false): ?CarbonImmutable
    {
        $start = CarbonImmutable::parse($rec->start_date)->startOfDay();
        if ($date->lt($start)) {
            return $rec->end_date && $start->gt(CarbonImmutable::parse($rec->end_date)) ? null : $start;
        }

        $approx = match ($rec->frequency) {
            'daily' => (int) $start->diffInDays($date),
            'weekly' => intdiv((int) $start->diffInDays($date), 7),
            'monthly' => (int) $start->diffInMonths($date),
            'quarterly' => intdiv((int) $start->diffInMonths($date), 3),
            'yearly' => (int) $start->diffInYears($date),
        };
        $n = max(0, $approx - 1);

        do {
            $candidate = $this->occurrence($start, $rec->frequency, $n++);
        } while ($strict ? $candidate->lte($date) : $candidate->lt($date));

        if ($rec->end_date && $candidate->gt(CarbonImmutable::parse($rec->end_date))) {
            return null;
        }

        return $candidate;
    }

    /** Upcoming dates for previews / forecasting (never posted). */
    public function upcoming(RecurringTransaction $rec, CarbonImmutable $until, int $limit = 400): array
    {
        if ($rec->status !== 'active' || ! $rec->next_run_date) {
            return [];
        }

        $dates = [];
        $date = CarbonImmutable::parse($rec->next_run_date);
        $remaining = $rec->max_occurrences ? max(0, $rec->max_occurrences - $rec->occurrences_count) : PHP_INT_MAX;

        while ($date && $date->lte($until) && count($dates) < min($limit, $remaining)) {
            $dates[] = $date;
            $date = $this->nextOnOrAfter($rec, $date, true);
        }

        return $dates;
    }

    public function initialise(RecurringTransaction $rec): void
    {
        $next = $this->nextOnOrAfter($rec, CarbonImmutable::today()->max(CarbonImmutable::parse($rec->start_date)));
        $rec->forceFill([
            'next_run_date' => $next?->toDateString(),
            'status' => $next ? 'active' : 'completed',
        ]);
    }

    /** Runs every due template (called by the scheduler). Returns [executed, failed]. */
    public function runDue(?CarbonImmutable $today = null): array
    {
        $today ??= CarbonImmutable::today();
        $executed = 0;
        $failed = 0;

        RecurringTransaction::query()->withoutGlobalScope('company')
            ->where('status', 'active')
            ->whereNotNull('next_run_date')
            ->whereDate('next_run_date', '<=', $today->toDateString())
            ->orderBy('id')
            ->chunkById(100, function ($items) use ($today, &$executed, &$failed) {
                foreach ($items as $rec) {
                    $guard = 0;
                    while ($guard++ < self::MAX_CATCH_UP) {
                        $rec->refresh();
                        if ($rec->status !== 'active' || ! $rec->next_run_date || $rec->next_run_date->gt($today)) {
                            break;
                        }
                        $before = $rec->next_run_date->toDateString();
                        $result = $this->execute($rec, CarbonImmutable::parse($before));
                        if ($result === 'success') {
                            $executed++;
                        } elseif ($result === 'failed') {
                            $failed++;
                        }
                        $rec->refresh();
                        if ($result !== 'success' && $rec->next_run_date?->toDateString() === $before) {
                            break; // not advanced: retried on the next scheduler run
                        }
                    }
                }
            });

        return [$executed, $failed];
    }

    /** Executes one scheduled date. Returns success | failed | skipped. */
    public function execute(RecurringTransaction $rec, CarbonImmutable $date): string
    {
        $company = Company::query()->find($rec->company_id);
        if (! $company || $company->status !== 'active') {
            return 'skipped';
        }

        $previous = $this->current->get();
        $this->current->set($company);
        $error = null;

        try {
            $result = DB::transaction(function () use ($rec, $date, &$error) {
                /** @var RecurringTransaction $locked */
                $locked = RecurringTransaction::query()->whereKey($rec->id)->lockForUpdate()->firstOrFail();

                $execution = RecurringExecution::query()
                    ->where('recurring_transaction_id', $locked->id)
                    ->whereDate('scheduled_for', $date->toDateString())
                    ->first();

                if ($execution?->status === 'success') {
                    $this->advance($locked, $date);

                    return 'skipped';
                }

                try {
                    $tx = $this->ledger->post(
                        $locked->financial_account_id,
                        $locked->type === 'income' ? Transaction::TYPE_INCOME : Transaction::TYPE_EXPENSE,
                        $locked->type === 'income' ? Transaction::IN : Transaction::OUT,
                        (string) $locked->amount,
                        [
                            'category_id' => $locked->category_id,
                            'department_id' => $locked->department_id,
                            'customer_id' => $locked->customer_id,
                            'supplier_id' => $locked->supplier_id,
                            'date' => $date->toDateString(),
                            'description' => $locked->description ?: $locked->name.' (recurring)',
                            'source' => $locked,
                            'created_by' => $locked->created_by,
                        ],
                    );

                    $this->recordExecution($locked, $date, $execution, 'success', $tx->id, null);
                    $locked->forceFill([
                        'occurrences_count' => $locked->occurrences_count + 1,
                        'last_run_date' => $date->toDateString(),
                        'failure_count' => 0,
                        'last_error' => null,
                    ]);
                    $this->advance($locked, $date);

                    return 'success';
                } catch (\Throwable $e) {
                    $error = $e->getMessage();
                    $attempts = ($execution?->attempts ?? 0) + 1;
                    $this->recordExecution($locked, $date, $execution, 'failed', null, $error, $attempts);
                    $locked->forceFill([
                        'failure_count' => $locked->failure_count + 1,
                        'last_error' => mb_substr($error, 0, 500),
                    ]);

                    if ($attempts >= self::MAX_ATTEMPTS) {
                        $this->advance($locked, $date); // give up on this date, move to the next one
                    } else {
                        $locked->save();
                    }

                    return 'failed';
                }
            });
        } finally {
            $this->current->set($previous);
        }

        if ($result === 'failed') {
            Log::warning('Recurring transaction failed', ['recurring' => $rec->id, 'date' => $date->toDateString(), 'error' => $error]);
            try {
                $this->targets->send(
                    $this->targets->withPermission($rec->company_id, 'recurring.manage'),
                    new RecurringTransactionFailed($rec->id, $rec->name, $date->toDateString(), (string) $error, $rec->company_id),
                );
            } catch (\Throwable) {
            }
        }

        return $result;
    }

    public function pause(RecurringTransaction $rec): void
    {
        $rec->forceFill(['status' => 'paused'])->save();
        $this->audit->log('recurring.paused', $rec);
    }

    /** Resuming skips the periods missed while paused (no surprise back-posting). */
    public function resume(RecurringTransaction $rec): void
    {
        $next = $this->nextOnOrAfter($rec, CarbonImmutable::today());
        $done = $rec->max_occurrences && $rec->occurrences_count >= $rec->max_occurrences;
        $rec->forceFill([
            'status' => $next && ! $done ? 'active' : 'completed',
            'next_run_date' => $done ? null : $next?->toDateString(),
        ])->save();
        $this->audit->log('recurring.resumed', $rec);
    }

    private function advance(RecurringTransaction $rec, CarbonImmutable $date): void
    {
        $next = $this->nextOnOrAfter($rec, $date, true);
        $reachedMax = $rec->max_occurrences && $rec->occurrences_count >= $rec->max_occurrences;

        $rec->forceFill([
            'next_run_date' => $reachedMax ? null : $next?->toDateString(),
            'status' => ($reachedMax || ! $next) ? 'completed' : $rec->status,
        ])->save();
    }

    private function recordExecution(RecurringTransaction $rec, CarbonImmutable $date, ?RecurringExecution $existing, string $status, ?int $txId, ?string $error, int $attempts = 1): void
    {
        $execution = $existing ?? new RecurringExecution;
        $execution->forceFill([
            'recurring_transaction_id' => $rec->id,
            'company_id' => $rec->company_id,
            'scheduled_for' => $date->toDateString(),
            'status' => $status,
            'transaction_id' => $txId,
            'error' => $error ? mb_substr($error, 0, 500) : null,
            'attempts' => $existing ? max($attempts, $existing->attempts + ($status === 'success' ? 1 : 0)) : $attempts,
            'executed_at' => now(),
        ])->save();
    }
}
