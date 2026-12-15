<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Resources\TransactionResource;
use App\Models\Budget;
use App\Models\Expense;
use App\Models\FinancialAccount;
use App\Models\Invoice;
use App\Models\Transaction;
use App\Services\BudgetService;
use App\Services\CashFlowService;
use App\Services\ReportService;
use App\Support\Money;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class DashboardController extends Controller
{
    public function __construct(
        private ReportService $reports,
        private CashFlowService $cashFlow,
        private BudgetService $budgets,
    ) {}

    /** Role-aware overview: sections the user lacks permission for are omitted. */
    public function index(Request $request): JsonResponse
    {
        $user = $request->user();
        $company = current_company();
        $today = CarbonImmutable::today();
        $monthStart = $today->startOfMonth();
        $prevStart = $monthStart->subMonthNoOverflow();
        $prevEnd = $monthStart->subDay();
        $data = ['currency' => $company->currency];

        if ($user->can('reports.view') || $user->can('accounts.view')) {
            $accounts = FinancialAccount::query()->where('is_active', true)->orderBy('name')->get();
            $base = $accounts->where('currency', $company->currency);

            $sum = fn (string $type, $from, $to) => (string) (Transaction::query()->reportable()->where('type', $type)
                ->whereBetween('date', [$from->toDateString(), $to->toDateString()])->sum('amount') ?: '0');

            $income = $sum('income', $monthStart, $today);
            $expense = $sum('expense', $monthStart, $today);
            $prevIncome = $sum('income', $prevStart, $prevEnd);
            $prevExpense = $sum('expense', $prevStart, $prevEnd);
            $net = Money::sub($income, $expense);
            $prevNet = Money::sub($prevIncome, $prevExpense);

            $data['kpis'] = [
                'total_balance' => Money::str(Money::add(...($base->pluck('current_balance')->all() ?: ['0']))),
                'month_income' => Money::str($income),
                'month_expenses' => Money::str($expense),
                'month_net' => Money::str($net),
                'income_change_percent' => $this->change($income, $prevIncome),
                'expenses_change_percent' => $this->change($expense, $prevExpense),
                'net_change_percent' => $this->change((string) $net, (string) $prevNet),
            ];
            $data['accounts'] = $accounts->map(fn ($a) => [
                'id' => $a->id, 'name' => $a->name, 'type' => $a->type, 'currency' => $a->currency,
                'current_balance' => (string) $a->current_balance, 'color' => $a->color,
            ])->values();
        }

        if ($user->can('reports.view')) {
            $data['monthly'] = $this->reports->monthly($today->subMonthsNoOverflow(5)->startOfMonth(), $today);
            $data['cash_flow'] = collect($this->cashFlow->actual($today->subMonthsNoOverflow(5)->startOfMonth(), $today, 'month')['series'])
                ->map(fn ($s) => ['label' => $s['label'], 'inflow' => $s['inflow'], 'outflow' => $s['outflow'], 'closing_balance' => $s['closing_balance']]);
            $data['expense_distribution'] = Transaction::query()->reportable()->where('transactions.type', 'expense')
                ->whereBetween('transactions.date', [$monthStart->toDateString(), $today->toDateString()])
                ->leftJoin('categories', 'categories.id', '=', 'transactions.category_id')
                ->selectRaw("COALESCE(categories.name, 'Uncategorized') as name, MAX(categories.color) as color, SUM(transactions.amount) as total")
                ->groupBy('name')->orderByDesc('total')->limit(6)->get()
                ->map(fn ($r) => ['name' => $r->name, 'color' => $r->color, 'total' => Money::str($r->total)]);
        }

        if ($user->can('invoices.view')) {
            $open = Invoice::query()->open();
            $data['receivables'] = [
                'outstanding' => Money::str((clone $open)->sum('balance_due') ?: '0'),
                'overdue' => Money::str(Invoice::query()->where('status', Invoice::OVERDUE)->sum('balance_due') ?: '0'),
                'overdue_count' => Invoice::query()->where('status', Invoice::OVERDUE)->count(),
                'open_count' => (clone $open)->count(),
            ];
            $data['upcoming_invoices'] = Invoice::query()->open()->with('customer:id,name')
                ->orderBy('due_date')->limit(5)->get()
                ->map(fn ($i) => ['id' => $i->id, 'number' => $i->number, 'customer' => $i->customer?->name, 'due_date' => $i->due_date->toDateString(), 'balance_due' => (string) $i->balance_due, 'status' => $i->status, 'currency' => $i->currency]);
        }

        if ($user->can('expenses.approve') || $user->can('expenses.process') || $user->can('expenses.view_all')) {
            $data['expenses'] = [
                'pending_count' => Expense::query()->where('status', Expense::PENDING)->count(),
                'pending_total' => Money::str(Expense::query()->where('status', Expense::PENDING)->sum('amount') ?: '0'),
                'approved_unpaid_count' => Expense::query()->where('status', Expense::APPROVED)->count(),
                'approved_unpaid_total' => Money::str(Expense::query()->where('status', Expense::APPROVED)->sum('amount') ?: '0'),
            ];
        }

        $data['my_expenses'] = Expense::query()->where('requested_by', $user->id)
            ->selectRaw('status, COUNT(*) as c')->groupBy('status')->pluck('c', 'status');

        if ($user->can('budgets.view')) {
            $data['budgets'] = Budget::query()->where('is_active', true)
                ->whereDate('start_date', '<=', $today)->whereDate('end_date', '>=', $today)
                ->with('category:id,name,color')->limit(20)->get()
                ->map(fn ($b) => ['id' => $b->id, 'name' => $b->name, 'amount' => (string) $b->amount, 'category' => $b->category?->name] + $this->budgets->summary($b))
                ->sortByDesc(fn ($b) => (float) $b['utilization_percent'])->take(5)->values();
        }

        if ($user->can('transactions.view')) {
            $data['recent_transactions'] = TransactionResource::collection(
                Transaction::query()->with(['account', 'category'])->latest('date')->latest('id')->limit(8)->get()
            )->resolve();
        }

        return $this->ok($data);
    }

    /** Analytics: 12-month trends, distribution, utilization. */
    public function analytics(Request $request): JsonResponse
    {
        abort_unless($request->user()->can('reports.view'), 403);
        $months = (int) ($request->validate(['months' => ['nullable', 'integer', 'between:3,24']])['months'] ?? 12);

        $today = CarbonImmutable::today();
        $from = $today->subMonthsNoOverflow($months - 1)->startOfMonth();
        $monthly = $this->reports->monthly($from, $today);

        $income = Money::add(...array_column($monthly, 'income') ?: ['0']);
        $expenses = Money::add(...array_column($monthly, 'expenses') ?: ['0']);

        $byCategory = fn (string $type) => Transaction::query()->reportable()->where('transactions.type', $type)
            ->whereBetween('transactions.date', [$from->toDateString(), $today->toDateString()])
            ->leftJoin('categories', 'categories.id', '=', 'transactions.category_id')
            ->selectRaw("COALESCE(categories.name, 'Uncategorized') as name, MAX(categories.color) as color, SUM(transactions.amount) as total")
            ->groupBy('name')->orderByDesc('total')->get()
            ->map(fn ($r) => ['name' => $r->name, 'color' => $r->color, 'total' => Money::str($r->total)]);

        $budgets = Budget::query()->where('is_active', true)
            ->whereDate('start_date', '<=', $today)->whereDate('end_date', '>=', $today)
            ->get()->map(fn ($b) => ['name' => $b->name, 'amount' => (string) $b->amount] + $this->budgets->summary($b))->values();

        $topCustomers = Transaction::query()->reportable()->where('transactions.type', 'income')
            ->whereNotNull('transactions.customer_id')
            ->whereBetween('transactions.date', [$from->toDateString(), $today->toDateString()])
            ->join('customers', 'customers.id', '=', 'transactions.customer_id')
            ->selectRaw('customers.name as name, SUM(transactions.amount) as total')
            ->groupBy('customers.name')->orderByDesc('total')->limit(5)->get()
            ->map(fn ($r) => ['name' => $r->name, 'total' => Money::str($r->total)]);

        return $this->ok([
            'currency' => current_company()->currency,
            'from' => $from->toDateString(),
            'to' => $today->toDateString(),
            'totals' => [
                'income' => Money::str($income),
                'expenses' => Money::str($expenses),
                'net_profit' => Money::str($income->minus($expenses)),
                'profit_margin' => (string) Money::ratio($income->minus($expenses), $income),
                'avg_monthly_income' => Money::str(Money::div($income, (string) $months)),
                'avg_monthly_expenses' => Money::str(Money::div($expenses, (string) $months)),
            ],
            'monthly' => $monthly,
            'income_by_category' => $byCategory('income'),
            'expense_by_category' => $byCategory('expense'),
            'budget_utilization' => $budgets,
            'top_customers' => $topCustomers,
        ]);
    }

    private function change(string $current, string $previous): ?string
    {
        if (Money::of($previous)->isZero()) {
            return null;
        }

        return (string) Money::ratio(Money::sub($current, $previous), Money::of($previous)->abs());
    }
}
