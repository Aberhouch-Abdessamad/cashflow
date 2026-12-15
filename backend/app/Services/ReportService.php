<?php

namespace App\Services;

use App\Models\Budget;
use App\Models\Expense;
use App\Models\Invoice;
use App\Models\Transaction;
use App\Support\Money;
use Carbon\CarbonImmutable;

/**
 * Financial reports. Every report returns:
 *   title, period, summary (label => value), tables (for export), and chart-friendly extras.
 * All figures are computed in SQL with DECIMAL arithmetic and normalised as strings.
 * Income/expense reports use the ledger (posted income/expense entries; reversed pairs excluded).
 */
class ReportService
{
    public const TYPES = [
        'profit-loss' => 'Profit & Loss',
        'income' => 'Income',
        'expenses' => 'Expenses',
        'cash-flow' => 'Cash Flow',
        'receivables' => 'Accounts Receivable',
        'payables' => 'Accounts Payable',
        'budget-performance' => 'Budget Performance',
        'tax-summary' => 'Tax Summary',
    ];

    public function __construct(private CashFlowService $cashFlow, private BudgetService $budgets) {}

    public function generate(string $type, CarbonImmutable $from, CarbonImmutable $to): array
    {
        $report = match ($type) {
            'profit-loss' => $this->profitAndLoss($from, $to),
            'income' => $this->income($from, $to),
            'expenses' => $this->expenses($from, $to),
            'cash-flow' => $this->cashFlowReport($from, $to),
            'receivables' => $this->receivables($to),
            'payables' => $this->payables($to),
            'budget-performance' => $this->budgetPerformance($from, $to),
            'tax-summary' => $this->taxSummary($from, $to),
            default => throw new \InvalidArgumentException('Unknown report'),
        };

        return array_merge([
            'type' => $type,
            'title' => self::TYPES[$type],
            'company' => current_company()->name,
            'currency' => current_company()->currency,
            'from' => $from->toDateString(),
            'to' => $to->toDateString(),
            'generated_at' => now()->toIso8601String(),
        ], $report);
    }

    public function profitAndLoss(CarbonImmutable $from, CarbonImmutable $to): array
    {
        $income = $this->byCategory(Transaction::TYPE_INCOME, $from, $to);
        $expense = $this->byCategory(Transaction::TYPE_EXPENSE, $from, $to);
        $totalIncome = Money::add(...array_column($income, 'total') ?: ['0']);
        $totalExpense = Money::add(...array_column($expense, 'total') ?: ['0']);
        $net = $totalIncome->minus($totalExpense);

        // Same-length previous period for comparison
        $days = (int) $from->diffInDays($to) + 1;
        $prevFrom = $from->subDays($days);
        $prevTo = $from->subDay();
        $prevIncome = $this->sumType(Transaction::TYPE_INCOME, $prevFrom, $prevTo);
        $prevExpense = $this->sumType(Transaction::TYPE_EXPENSE, $prevFrom, $prevTo);
        $prevNet = Money::sub($prevIncome, $prevExpense);

        return [
            'summary' => [
                'Total income' => Money::str($totalIncome),
                'Total expenses' => Money::str($totalExpense),
                'Net profit' => Money::str($net),
                'Profit margin %' => (string) Money::ratio($net, $totalIncome),
            ],
            'comparison' => [
                'previous_from' => $prevFrom->toDateString(),
                'previous_to' => $prevTo->toDateString(),
                'income' => $prevIncome,
                'expenses' => $prevExpense,
                'net' => Money::str($prevNet),
            ],
            'monthly' => $this->monthly($from, $to),
            'tables' => [
                ['title' => 'Income', 'columns' => ['Category', 'Amount', '% of income'], 'rows' => array_map(fn ($r) => [$r['name'], $r['total'], (string) Money::ratio($r['total'], $totalIncome)], $income), 'footer' => ['Total income', Money::str($totalIncome), '100.00']],
                ['title' => 'Expenses', 'columns' => ['Category', 'Amount', '% of expenses'], 'rows' => array_map(fn ($r) => [$r['name'], $r['total'], (string) Money::ratio($r['total'], $totalExpense)], $expense), 'footer' => ['Total expenses', Money::str($totalExpense), '100.00']],
                ['title' => 'Result', 'columns' => ['', 'Amount'], 'rows' => [['Total income', Money::str($totalIncome)], ['Total expenses', Money::str($totalExpense)]], 'footer' => ['Net profit', Money::str($net)]],
            ],
            'charts' => ['income' => $income, 'expenses' => $expense],
        ];
    }

    public function income(CarbonImmutable $from, CarbonImmutable $to): array
    {
        $byCategory = $this->byCategory(Transaction::TYPE_INCOME, $from, $to);
        $total = Money::add(...array_column($byCategory, 'total') ?: ['0']);

        $byCustomer = $this->base(Transaction::TYPE_INCOME, $from, $to)
            ->leftJoin('customers', 'customers.id', '=', 'transactions.customer_id')
            ->selectRaw("COALESCE(customers.name, 'No customer') as name, COUNT(*) as count, SUM(transactions.amount) as total")
            ->groupBy('name')->orderByDesc('total')->limit(50)->get()
            ->map(fn ($r) => ['name' => $r->name, 'count' => (int) $r->count, 'total' => Money::str($r->total)])->all();

        return [
            'summary' => ['Total income' => Money::str($total), 'Transactions' => (string) $this->base(Transaction::TYPE_INCOME, $from, $to)->count()],
            'monthly' => $this->monthly($from, $to),
            'tables' => [
                ['title' => 'By category', 'columns' => ['Category', 'Amount', '%'], 'rows' => array_map(fn ($r) => [$r['name'], $r['total'], (string) Money::ratio($r['total'], $total)], $byCategory), 'footer' => ['Total', Money::str($total), '100.00']],
                ['title' => 'By customer', 'columns' => ['Customer', 'Receipts', 'Amount'], 'rows' => array_map(fn ($r) => [$r['name'], (string) $r['count'], $r['total']], $byCustomer)],
            ],
            'charts' => ['categories' => $byCategory],
        ];
    }

    public function expenses(CarbonImmutable $from, CarbonImmutable $to): array
    {
        $byCategory = $this->byCategory(Transaction::TYPE_EXPENSE, $from, $to);
        $total = Money::add(...array_column($byCategory, 'total') ?: ['0']);

        $group = fn (string $table, string $fk, string $empty) => $this->base(Transaction::TYPE_EXPENSE, $from, $to)
            ->leftJoin($table, "{$table}.id", '=', "transactions.{$fk}")
            ->selectRaw("COALESCE({$table}.name, '{$empty}') as name, COUNT(*) as count, SUM(transactions.amount) as total")
            ->groupBy('name')->orderByDesc('total')->limit(50)->get()
            ->map(fn ($r) => [$r->name, (string) $r->count, Money::str($r->total)])->all();

        return [
            'summary' => ['Total expenses' => Money::str($total), 'Transactions' => (string) $this->base(Transaction::TYPE_EXPENSE, $from, $to)->count()],
            'monthly' => $this->monthly($from, $to),
            'tables' => [
                ['title' => 'By category', 'columns' => ['Category', 'Amount', '%'], 'rows' => array_map(fn ($r) => [$r['name'], $r['total'], (string) Money::ratio($r['total'], $total)], $byCategory), 'footer' => ['Total', Money::str($total), '100.00']],
                ['title' => 'By supplier', 'columns' => ['Supplier', 'Payments', 'Amount'], 'rows' => $group('suppliers', 'supplier_id', 'No supplier')],
                ['title' => 'By department', 'columns' => ['Department', 'Payments', 'Amount'], 'rows' => $group('departments', 'department_id', 'Unassigned')],
            ],
            'charts' => ['categories' => $byCategory],
        ];
    }

    public function cashFlowReport(CarbonImmutable $from, CarbonImmutable $to): array
    {
        $cf = $this->cashFlow->actual($from, $to, 'month');

        return [
            'summary' => [
                'Opening balance' => $cf['opening_balance'],
                'Total inflows' => $cf['total_inflow'],
                'Total outflows' => $cf['total_outflow'],
                'Net change' => $cf['net_change'],
                'Closing balance' => $cf['closing_balance'],
            ],
            'series' => $cf['series'],
            'tables' => [
                ['title' => 'Monthly cash flow', 'columns' => ['Period', 'Opening', 'Inflows', 'Outflows', 'Net', 'Closing'],
                    'rows' => array_map(fn ($s) => [$s['label'], $s['opening_balance'], $s['inflow'], $s['outflow'], $s['net'], $s['closing_balance']], $cf['series'])],
                ['title' => 'Inflows by category', 'columns' => ['Category', 'Amount'], 'rows' => array_map(fn ($r) => [$r['name'], $r['total']], $cf['by_category']['inflow'])],
                ['title' => 'Outflows by category', 'columns' => ['Category', 'Amount'], 'rows' => array_map(fn ($r) => [$r['name'], $r['total']], $cf['by_category']['outflow'])],
            ],
        ];
    }

    public function receivables(CarbonImmutable $asOf): array
    {
        $invoices = Invoice::query()->open()->with('customer')->whereDate('issue_date', '<=', $asOf->toDateString())->orderBy('due_date')->get();
        $buckets = ['current' => Money::zero(), '1-30' => Money::zero(), '31-60' => Money::zero(), '61-90' => Money::zero(), '90+' => Money::zero()];
        $perCustomer = [];
        $rows = [];

        foreach ($invoices as $inv) {
            $days = $inv->due_date->lt($asOf) ? (int) $inv->due_date->diffInDays($asOf) : 0;
            $bucket = $this->agingBucket($days);
            $buckets[$bucket] = $buckets[$bucket]->plus(Money::of($inv->balance_due));
            $name = $inv->customer?->name ?? '—';
            $perCustomer[$name] ??= array_fill_keys(array_keys($buckets), Money::zero());
            $perCustomer[$name][$bucket] = $perCustomer[$name][$bucket]->plus(Money::of($inv->balance_due));
            $rows[] = [$inv->number, $name, $inv->issue_date->toDateString(), $inv->due_date->toDateString(), (string) $days, (string) $inv->total, (string) $inv->balance_due];
        }

        $total = Money::add(...array_values($buckets));

        return [
            'summary' => ['Total outstanding' => Money::str($total), 'Open invoices' => (string) $invoices->count(), 'Overdue (1+ days)' => Money::str($total->minus($buckets['current']))],
            'aging' => array_map(fn ($v) => Money::str($v), $buckets),
            'tables' => [
                ['title' => 'Aging by customer', 'columns' => ['Customer', 'Current', '1–30', '31–60', '61–90', '90+', 'Total'],
                    'rows' => collect($perCustomer)->map(fn ($b, $name) => array_merge([$name], array_map(fn ($v) => Money::str($v), array_values($b)), [Money::str(Money::add(...array_values($b)))]))->values()->all(),
                    'footer' => array_merge(['Total'], array_map(fn ($v) => Money::str($v), array_values($buckets)), [Money::str($total)])],
                ['title' => 'Open invoices', 'columns' => ['Invoice', 'Customer', 'Issued', 'Due', 'Days overdue', 'Total', 'Balance due'], 'rows' => $rows],
            ],
        ];
    }

    public function payables(CarbonImmutable $asOf): array
    {
        $expenses = Expense::query()->where('status', Expense::APPROVED)->with('supplier')->orderBy('expense_date')->get();
        $buckets = ['current' => Money::zero(), '1-30' => Money::zero(), '31-60' => Money::zero(), '61-90' => Money::zero(), '90+' => Money::zero()];
        $perSupplier = [];
        $rows = [];

        foreach ($expenses as $e) {
            $due = $e->due_date ?? $e->expense_date;
            $days = $due->lt($asOf) ? (int) $due->diffInDays($asOf) : 0;
            $bucket = $this->agingBucket($days);
            $buckets[$bucket] = $buckets[$bucket]->plus(Money::of($e->amount));
            $name = $e->supplier?->name ?? 'No supplier';
            $perSupplier[$name] = Money::add($perSupplier[$name] ?? '0', $e->amount);
            $rows[] = [$e->reference, $name, $e->title, $due->toDateString(), (string) $days, (string) $e->amount];
        }

        $total = Money::add(...array_values($buckets));

        return [
            'summary' => ['Total payable' => Money::str($total), 'Approved unpaid expenses' => (string) $expenses->count(), 'Overdue (1+ days)' => Money::str($total->minus($buckets['current']))],
            'aging' => array_map(fn ($v) => Money::str($v), $buckets),
            'tables' => [
                ['title' => 'By supplier', 'columns' => ['Supplier', 'Amount'], 'rows' => collect($perSupplier)->sort(fn ($a, $b) => Money::cmp($b, $a))->map(fn ($v, $k) => [$k, Money::str($v)])->values()->all(), 'footer' => ['Total', Money::str($total)]],
                ['title' => 'Approved unpaid expenses', 'columns' => ['Reference', 'Supplier', 'Title', 'Due', 'Days overdue', 'Amount'], 'rows' => $rows],
            ],
        ];
    }

    public function budgetPerformance(CarbonImmutable $from, CarbonImmutable $to): array
    {
        $budgets = Budget::query()->with(['category', 'department'])
            ->whereDate('start_date', '<=', $to->toDateString())
            ->whereDate('end_date', '>=', $from->toDateString())
            ->orderBy('start_date')->get();

        $rows = [];
        $totalBudget = Money::zero();
        $totalSpent = Money::zero();
        $items = [];

        foreach ($budgets as $b) {
            $s = $this->budgets->summary($b);
            $totalBudget = $totalBudget->plus(Money::of($b->amount));
            $totalSpent = $totalSpent->plus(Money::of($s['spent']));
            $rows[] = [$b->name, $b->category?->name ?? 'All', $b->department?->name ?? 'All', $b->start_date->toDateString().' → '.$b->end_date->toDateString(), (string) $b->amount, $s['spent'], $s['remaining'], $s['utilization_percent'], $s['status']];
            $items[] = ['id' => $b->id, 'name' => $b->name, 'amount' => (string) $b->amount] + $s;
        }

        return [
            'summary' => [
                'Budgets' => (string) $budgets->count(),
                'Total budgeted' => Money::str($totalBudget),
                'Total spent' => Money::str($totalSpent),
                'Overall utilization %' => (string) Money::ratio($totalSpent, $totalBudget),
            ],
            'items' => $items,
            'tables' => [[
                'title' => 'Budget vs actual',
                'columns' => ['Budget', 'Category', 'Department', 'Period', 'Budgeted', 'Spent', 'Remaining', 'Utilization %', 'Status'],
                'rows' => $rows,
            ]],
        ];
    }

    public function taxSummary(CarbonImmutable $from, CarbonImmutable $to): array
    {
        // Accrual basis: tax on invoices issued in the period.
        $invoiced = Invoice::query()->whereNotIn('status', [Invoice::DRAFT, Invoice::VOID])
            ->whereBetween('issue_date', [$from->toDateString(), $to->toDateString()]);
        $taxInvoiced = (string) ((clone $invoiced)->sum('tax_total') ?: '0');
        $taxableSales = (string) ((clone $invoiced)->selectRaw('COALESCE(SUM(subtotal - discount_total),0) as s')->value('s') ?: '0');

        // Cash basis: tax portion of receipts and of paid expenses.
        $taxCollected = (string) ($this->base(Transaction::TYPE_INCOME, $from, $to)->sum('transactions.tax_amount') ?: '0');
        $taxPaid = (string) ($this->base(Transaction::TYPE_EXPENSE, $from, $to)->sum('transactions.tax_amount') ?: '0');
        $net = Money::sub($taxCollected, $taxPaid);

        $byRate = \App\Models\InvoiceItem::query()
            ->join('invoices', 'invoices.id', '=', 'invoice_items.invoice_id')
            ->where('invoices.company_id', current_company()->id)
            ->whereNotIn('invoices.status', [Invoice::DRAFT, Invoice::VOID])
            ->whereBetween('invoices.issue_date', [$from->toDateString(), $to->toDateString()])
            ->selectRaw('invoice_items.tax_rate as rate, SUM(invoice_items.line_total) as base, SUM(invoice_items.line_tax) as tax')
            ->groupBy('invoice_items.tax_rate')->orderBy('invoice_items.tax_rate')->get()
            ->map(fn ($r) => [fmt_rate($r->rate).'%', Money::str($r->base), Money::str($r->tax)])->all();

        return [
            'summary' => [
                'Taxable sales (invoiced)' => Money::str($taxableSales),
                'Tax invoiced (accrual)' => Money::str($taxInvoiced),
                'Tax collected (cash)' => Money::str($taxCollected),
                'Tax paid on expenses' => Money::str($taxPaid),
                'Net tax position (cash)' => Money::str($net),
            ],
            'tables' => [
                ['title' => 'Invoiced tax by rate', 'columns' => ['Rate', 'Net amount', 'Tax'], 'rows' => $byRate],
                ['title' => 'Cash-basis position', 'columns' => ['', 'Amount'], 'rows' => [['Tax collected on receipts', Money::str($taxCollected)], ['Tax paid on expenses', Money::str($taxPaid)]], 'footer' => ['Net tax payable / (refundable)', Money::str($net)]],
            ],
            'note' => 'Figures are informational and do not constitute a tax filing. Confirm with your accountant.',
        ];
    }

    /** Monthly income / expense / net series. */
    public function monthly(CarbonImmutable $from, CarbonImmutable $to): array
    {
        $rows = Transaction::query()->reportable()
            ->whereBetween('date', [$from->toDateString(), $to->toDateString()])
            ->selectRaw("DATE_FORMAT(date, '%Y-%m') as ym")
            ->selectRaw("COALESCE(SUM(CASE WHEN type='income' THEN amount ELSE 0 END),0) as income")
            ->selectRaw("COALESCE(SUM(CASE WHEN type='expense' THEN amount ELSE 0 END),0) as expense")
            ->groupBy('ym')->get()->keyBy('ym');

        $out = [];
        foreach ($this->cashFlow->buckets($from, $to, 'month') as [$key, $label]) {
            $inc = (string) ($rows[$key]->income ?? '0');
            $exp = (string) ($rows[$key]->expense ?? '0');
            $out[] = ['period' => $key, 'label' => $label, 'income' => Money::str($inc), 'expenses' => Money::str($exp), 'net' => Money::str(Money::sub($inc, $exp))];
        }

        return $out;
    }

    private function base(string $type, CarbonImmutable $from, CarbonImmutable $to)
    {
        return Transaction::query()->reportable()->where('transactions.type', $type)
            ->whereBetween('transactions.date', [$from->toDateString(), $to->toDateString()]);
    }

    private function sumType(string $type, CarbonImmutable $from, CarbonImmutable $to): string
    {
        return Money::str((string) ($this->base($type, $from, $to)->sum('transactions.amount') ?: '0'));
    }

    private function byCategory(string $type, CarbonImmutable $from, CarbonImmutable $to): array
    {
        return $this->base($type, $from, $to)
            ->leftJoin('categories', 'categories.id', '=', 'transactions.category_id')
            ->selectRaw("COALESCE(categories.name, 'Uncategorized') as name, MAX(categories.color) as color, COUNT(*) as count, SUM(transactions.amount) as total")
            ->groupBy('name')->orderByDesc('total')->get()
            ->map(fn ($r) => ['name' => $r->name, 'color' => $r->color, 'count' => (int) $r->count, 'total' => Money::str($r->total)])
            ->all();
    }

    private function agingBucket(int $days): string
    {
        return match (true) {
            $days <= 0 => 'current',
            $days <= 30 => '1-30',
            $days <= 60 => '31-60',
            $days <= 90 => '61-90',
            default => '90+',
        };
    }
}
