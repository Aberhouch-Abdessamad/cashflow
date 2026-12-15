<?php

namespace App\Services;

use App\Models\Expense;
use App\Models\FinancialAccount;
use App\Models\Invoice;
use App\Models\RecurringTransaction;
use App\Models\Transaction;
use App\Support\Money;
use Carbon\CarbonImmutable;
use Carbon\CarbonPeriod;

/**
 * Cash flow from the ledger (actuals) and a forward-looking forecast.
 * Actual and forecast figures are returned in separate structures and never mixed.
 * Internal transfers are excluded from inflows/outflows (they net to zero).
 */
class CashFlowService
{
    public function __construct(private RecurringService $recurring) {}

    public function accountIds(?string $currency = null): array
    {
        $currency ??= current_company()->currency;

        return FinancialAccount::query()->where('currency', $currency)->pluck('id')->all();
    }

    /** Balance across accounts at the START of $date. */
    public function balanceAt(CarbonImmutable $date, array $accountIds): string
    {
        if (! $accountIds) {
            return '0.00';
        }

        $opening = FinancialAccount::query()->whereIn('id', $accountIds)
            ->whereDate('opening_date', '<', $date->toDateString())->sum('opening_balance');

        $net = Transaction::query()->whereIn('financial_account_id', $accountIds)
            ->whereDate('date', '<', $date->toDateString())
            ->selectRaw("COALESCE(SUM(CASE WHEN direction='in' THEN amount ELSE -amount END),0) as net")
            ->value('net');

        return Money::str(Money::add((string) ($opening ?: '0'), (string) ($net ?: '0')));
    }

    /**
     * Actual cash flow between two dates grouped by month (or day/week).
     */
    public function actual(CarbonImmutable $from, CarbonImmutable $to, string $interval = 'month', ?string $currency = null): array
    {
        $ids = $this->accountIds($currency);
        $opening = $this->balanceAt($from, $ids);

        $format = match ($interval) {
            'day' => '%Y-%m-%d',
            'week' => '%x-W%v',
            default => '%Y-%m',
        };

        $rows = $ids ? Transaction::query()->whereIn('financial_account_id', $ids)
            ->whereBetween('date', [$from->toDateString(), $to->toDateString()])
            ->where('type', '!=', Transaction::TYPE_TRANSFER)
            ->selectRaw("DATE_FORMAT(date, '{$format}') as bucket")
            ->selectRaw("COALESCE(SUM(CASE WHEN direction='in' THEN amount ELSE 0 END),0) as inflow")
            ->selectRaw("COALESCE(SUM(CASE WHEN direction='out' THEN amount ELSE 0 END),0) as outflow")
            ->groupBy('bucket')->get()->keyBy('bucket') : collect();

        // Opening balances of accounts created inside the window behave like inflows of that bucket.
        $openings = FinancialAccount::query()->whereIn('id', $ids)
            ->whereBetween('opening_date', [$from->toDateString(), $to->toDateString()])
            ->get(['opening_balance', 'opening_date'])
            ->groupBy(fn ($a) => $this->bucketKey(CarbonImmutable::parse($a->opening_date), $interval))
            ->map(fn ($g) => Money::str(Money::add(...$g->pluck('opening_balance')->all())));

        $series = [];
        $running = Money::of($opening);
        $totalIn = Money::zero();
        $totalOut = Money::zero();

        foreach ($this->buckets($from, $to, $interval) as [$key, $label, $start, $end]) {
            $in = Money::add($rows[$key]->inflow ?? '0', $openings[$key] ?? '0');
            $out = Money::of($rows[$key]->outflow ?? '0');
            $open = $running;
            $running = $running->plus($in)->minus($out);
            $totalIn = $totalIn->plus($in);
            $totalOut = $totalOut->plus($out);

            $series[] = [
                'period' => $key,
                'label' => $label,
                'start' => $start,
                'end' => $end,
                'opening_balance' => Money::str($open),
                'inflow' => Money::str($in),
                'outflow' => Money::str($out),
                'net' => Money::str($in->minus($out)),
                'closing_balance' => Money::str($running),
            ];
        }

        return [
            'currency' => $currency ?? current_company()->currency,
            'from' => $from->toDateString(),
            'to' => $to->toDateString(),
            'opening_balance' => $opening,
            'total_inflow' => Money::str($totalIn),
            'total_outflow' => Money::str($totalOut),
            'net_change' => Money::str($totalIn->minus($totalOut)),
            'closing_balance' => Money::str($running),
            'series' => $series,
            'by_category' => $this->byCategory($from, $to, $ids),
        ];
    }

    /**
     * Forecast for the next N months from known commitments:
     *  + open invoice balances by due date (overdue → first month)
     *  − approved, unpaid expenses by due date (or expense date)
     *  ± active recurring templates' scheduled occurrences
     */
    public function forecast(int $months = 3, ?string $currency = null): array
    {
        $currency ??= current_company()->currency;
        $ids = $this->accountIds($currency);
        $today = CarbonImmutable::today();
        $end = $today->addMonthsNoOverflow($months - 1)->endOfMonth();
        $start = $today->startOfMonth();

        $buckets = [];
        foreach ($this->buckets($start, $end, 'month') as [$key, $label]) {
            $buckets[$key] = ['period' => $key, 'label' => $label, 'receivables' => Money::zero(), 'payables' => Money::zero(), 'recurring_in' => Money::zero(), 'recurring_out' => Money::zero()];
        }
        $firstKey = array_key_first($buckets);
        $put = function (string $field, CarbonImmutable $date, $amount) use (&$buckets, $firstKey) {
            $key = $date->lt(CarbonImmutable::today()) ? $firstKey : $date->format('Y-m');
            if (isset($buckets[$key])) {
                $buckets[$key][$field] = $buckets[$key][$field]->plus(Money::of($amount));
            }
        };

        Invoice::query()->open()->where('currency', $currency)->whereDate('due_date', '<=', $end->toDateString())
            ->get(['due_date', 'balance_due'])
            ->each(fn ($i) => $put('receivables', CarbonImmutable::parse($i->due_date), $i->balance_due));

        Expense::query()->where('status', Expense::APPROVED)->where('currency', $currency)
            ->get(['due_date', 'expense_date', 'amount'])
            ->each(fn ($e) => $put('payables', CarbonImmutable::parse($e->due_date ?? $e->expense_date), $e->amount));

        RecurringTransaction::query()->where('status', 'active')->whereIn('financial_account_id', $ids)->get()
            ->each(function ($r) use ($put, $end) {
                foreach ($this->recurring->upcoming($r, $end) as $date) {
                    $put($r->type === 'income' ? 'recurring_in' : 'recurring_out', $date, $r->amount);
                }
            });

        $running = Money::of($this->balanceAt($today->addDay(), $ids));
        $startingBalance = Money::str($running);
        $series = [];
        foreach ($buckets as $b) {
            $in = $b['receivables']->plus($b['recurring_in']);
            $out = $b['payables']->plus($b['recurring_out']);
            $open = $running;
            $running = $running->plus($in)->minus($out);
            $series[] = [
                'period' => $b['period'],
                'label' => $b['label'],
                'is_forecast' => true,
                'opening_balance' => Money::str($open),
                'expected_receivables' => Money::str($b['receivables']),
                'expected_payables' => Money::str($b['payables']),
                'recurring_income' => Money::str($b['recurring_in']),
                'recurring_expenses' => Money::str($b['recurring_out']),
                'projected_inflow' => Money::str($in),
                'projected_outflow' => Money::str($out),
                'projected_net' => Money::str($in->minus($out)),
                'projected_closing_balance' => Money::str($running),
            ];
        }

        return [
            'currency' => $currency,
            'starting_balance' => $startingBalance,
            'months' => $months,
            'series' => $series,
            'lowest_projected_balance' => $series ? Money::str(collect($series)->reduce(
                fn ($min, $s) => $min === null || Money::cmp($s['projected_closing_balance'], $min) < 0 ? $s['projected_closing_balance'] : $min
            )) : $startingBalance,
            'assumptions' => [
                'Open invoices are collected on their due date (overdue balances in the current month).',
                'Approved, unpaid expenses are paid on their due date (or expense date).',
                'Active recurring transactions post on schedule.',
            ],
        ];
    }

    private function byCategory(CarbonImmutable $from, CarbonImmutable $to, array $ids): array
    {
        if (! $ids) {
            return ['inflow' => [], 'outflow' => []];
        }

        $rows = Transaction::query()->whereIn('transactions.financial_account_id', $ids)
            ->whereBetween('transactions.date', [$from->toDateString(), $to->toDateString()])
            ->where('transactions.type', '!=', Transaction::TYPE_TRANSFER)
            ->leftJoin('categories', 'categories.id', '=', 'transactions.category_id')
            ->selectRaw("transactions.direction, COALESCE(categories.name, 'Uncategorized') as name, MAX(categories.color) as color, SUM(transactions.amount) as total")
            ->groupBy('transactions.direction', 'name')
            ->orderByDesc('total')
            ->get();

        $map = fn ($dir) => $rows->where('direction', $dir)->map(fn ($r) => ['name' => $r->name, 'color' => $r->color, 'total' => Money::str($r->total)])->values()->all();

        return ['inflow' => $map('in'), 'outflow' => $map('out')];
    }

    /** @return array<int, array{0:string,1:string,2:string,3:string}> */
    public function buckets(CarbonImmutable $from, CarbonImmutable $to, string $interval): array
    {
        $out = [];
        if ($interval === 'day') {
            foreach (CarbonPeriod::create($from, $to) as $d) {
                $d = CarbonImmutable::parse($d);
                $out[] = [$d->format('Y-m-d'), $d->format('M j'), $d->toDateString(), $d->toDateString()];
            }
        } elseif ($interval === 'week') {
            $cursor = $from->startOfWeek();
            while ($cursor->lte($to)) {
                $out[] = [$cursor->format('o-\WW'), 'W'.$cursor->format('W').' '.$cursor->format('M j'), $cursor->max($from)->toDateString(), $cursor->endOfWeek()->min($to)->toDateString()];
                $cursor = $cursor->addWeek();
            }
        } else {
            $cursor = $from->startOfMonth();
            while ($cursor->lte($to)) {
                $out[] = [$cursor->format('Y-m'), $cursor->format('M Y'), $cursor->max($from)->toDateString(), $cursor->endOfMonth()->min($to)->toDateString()];
                $cursor = $cursor->addMonthNoOverflow();
            }
        }

        return $out;
    }

    private function bucketKey(CarbonImmutable $d, string $interval): string
    {
        return match ($interval) {
            'day' => $d->format('Y-m-d'),
            'week' => $d->format('o-\WW'),
            default => $d->format('Y-m'),
        };
    }
}
