<?php

namespace App\Services\Accounting;

use App\Exceptions\FinancialOperationException;
use App\Models\AccountingPeriod;
use App\Models\Company;
use App\Models\JournalEntry;
use App\Services\AuditLogger;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;

/**
 * Monthly accounting periods following the company's fiscal year.
 * Closed periods reject every new posting dated inside them, including
 * operational transactions, until someone with permission reopens them.
 */
class PeriodService
{
    public function __construct(private AuditLogger $audit) {}

    /** Creates the 12 monthly periods of the fiscal year containing $date (idempotent). */
    public function ensureFiscalYear(Company $company, CarbonImmutable $date): void
    {
        $startMonth = max(1, min(12, (int) $company->fiscal_year_start));
        $yearStart = CarbonImmutable::create($date->year, $startMonth, 1);
        if ($yearStart->greaterThan($date)) {
            $yearStart = $yearStart->subYear();
        }

        for ($i = 0; $i < 12; $i++) {
            $start = $yearStart->addMonthsNoOverflow($i);
            $exists = AccountingPeriod::query()->forCompany($company->id)->whereDate('start_date', $start->toDateString())->exists();
            if ($exists) {
                continue;
            }
            $period = new AccountingPeriod;
            $period->forceFill([
                'company_id' => $company->id,
                'name' => $start->format('M Y'),
                'start_date' => $start->toDateString(),
                'end_date' => $start->endOfMonth()->toDateString(),
                'status' => 'open',
            ])->save();
        }
    }

    public function periodFor(int $companyId, string|\DateTimeInterface $date): ?AccountingPeriod
    {
        $d = $date instanceof \DateTimeInterface ? $date->format('Y-m-d') : substr($date, 0, 10);

        return AccountingPeriod::query()->forCompany($companyId)
            ->whereDate('start_date', '<=', $d)->whereDate('end_date', '>=', $d)->first();
    }

    /** Throws when the date falls in a closed period. Dates without a period are allowed. */
    public function assertOpen(int $companyId, string|\DateTimeInterface $date, string $field = 'date'): void
    {
        $period = $this->periodFor($companyId, $date);
        if ($period && $period->isClosed()) {
            throw FinancialOperationException::field($field, "The accounting period {$period->name} is closed. Ask someone who can reopen periods, or use a date in an open period.");
        }
    }

    public function close(AccountingPeriod $period, int $userId): AccountingPeriod
    {
        return DB::transaction(function () use ($period, $userId) {
            $locked = AccountingPeriod::query()->whereKey($period->id)->lockForUpdate()->firstOrFail();
            if ($locked->isClosed()) {
                throw FinancialOperationException::field('period', "{$locked->name} is already closed.", 409);
            }

            // Earlier periods must be closed first, so books are closed in order.
            $openBefore = AccountingPeriod::query()->forCompany($locked->company_id)
                ->whereDate('end_date', '<', $locked->start_date->toDateString())->where('status', 'open')->orderBy('start_date')->first();
            if ($openBefore) {
                throw FinancialOperationException::field('period', "Close {$openBefore->name} first. Periods are closed in order.");
            }

            $drafts = JournalEntry::query()->forCompany($locked->company_id)->where('status', JournalEntry::DRAFT)
                ->whereBetween('date', [$locked->start_date->toDateString(), $locked->end_date->toDateString()])->count();
            if ($drafts > 0) {
                throw FinancialOperationException::field('period', "{$drafts} draft journal ".($drafts === 1 ? 'entry is' : 'entries are')." dated in {$locked->name}. Post or void them before closing.");
            }

            $locked->forceFill(['status' => 'closed', 'closed_at' => now(), 'closed_by' => $userId])->save();
            $this->audit->log('accounting.period_closed', $locked, ['status' => 'open'], ['status' => 'closed'], "Closed {$locked->name}");

            return $locked;
        });
    }

    public function reopen(AccountingPeriod $period, int $userId, string $reason): AccountingPeriod
    {
        return DB::transaction(function () use ($period, $userId, $reason) {
            $locked = AccountingPeriod::query()->whereKey($period->id)->lockForUpdate()->firstOrFail();
            if (! $locked->isClosed()) {
                throw FinancialOperationException::field('period', "{$locked->name} is already open.", 409);
            }

            // Later closed periods must be reopened first.
            $closedAfter = AccountingPeriod::query()->forCompany($locked->company_id)
                ->whereDate('start_date', '>', $locked->end_date->toDateString())->where('status', 'closed')->orderByDesc('start_date')->first();
            if ($closedAfter) {
                throw FinancialOperationException::field('period', "Reopen {$closedAfter->name} first. Periods are reopened from the latest.");
            }

            $locked->forceFill(['status' => 'open', 'reopened_at' => now(), 'reopened_by' => $userId, 'reopen_reason' => mb_substr($reason, 0, 250)])->save();
            $this->audit->log('accounting.period_reopened', $locked, ['status' => 'closed'], ['status' => 'open', 'reason' => $reason], "Reopened {$locked->name}");

            return $locked;
        });
    }
}
