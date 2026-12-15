<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\Intelligence\BudgetRequest;
use App\Http\Resources\TransactionResource;
use App\Models\Budget;
use App\Models\Transaction;
use App\Services\AuditLogger;
use App\Services\BudgetService;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class BudgetController extends Controller
{
    public function __construct(private BudgetService $budgets, private AuditLogger $audit) {}

    public function index(Request $request): JsonResponse
    {
        abort_unless($request->user()->can('budgets.view'), 403);

        $items = Budget::query()->with(['category', 'department'])
            ->when($request->query('period_type'), fn ($q, $v) => $q->where('period_type', $v))
            ->when($request->query('status') === 'current', fn ($q) => $q->whereDate('start_date', '<=', today())->whereDate('end_date', '>=', today()))
            ->when($request->query('status') === 'upcoming', fn ($q) => $q->whereDate('start_date', '>', today()))
            ->when($request->query('status') === 'past', fn ($q) => $q->whereDate('end_date', '<', today()))
            ->when($request->query('year'), fn ($q, $y) => $q->whereYear('start_date', $y))
            ->orderByDesc('start_date')->orderBy('name')
            ->get();

        $data = $items->map(fn (Budget $b) => $this->present($b));

        return $this->ok($data, meta: [
            'counts' => [
                'on_track' => $data->where('status', 'on_track')->count(),
                'warning' => $data->where('status', 'warning')->count(),
                'exceeded' => $data->where('status', 'exceeded')->count(),
            ],
        ]);
    }

    public function store(BudgetRequest $request): JsonResponse
    {
        $data = $request->validated();
        $repeat = $data['period_type'] === 'monthly' ? (int) ($data['repeat_months'] ?? 1) : 1;

        $created = DB::transaction(function () use ($data, $repeat) {
            $out = [];
            for ($i = 0; $i < $repeat; $i++) {
                [$start, $end] = $this->range($data['period_type'], $data['period'], $i);
                $budget = new Budget;
                $budget->fill(collect($data)->except(['period', 'repeat_months'])->all());
                $budget->forceFill([
                    'start_date' => $start->toDateString(),
                    'end_date' => $end->toDateString(),
                    'alert_threshold' => $data['alert_threshold'] ?? 80,
                    'is_active' => $data['is_active'] ?? true,
                    'created_by' => auth()->id(),
                ])->save();
                $this->audit->log('budget.created', $budget, [], ['name' => $budget->name, 'amount' => (string) $budget->amount]);
                $out[] = $budget;
            }

            return $out;
        });

        foreach ($created as $b) {
            $this->budgets->evaluate($b);
        }

        return $this->created(collect($created)->map(fn ($b) => $this->present($b->load(['category', 'department']))), count($created) > 1 ? count($created).' budgets created.' : 'Budget created.');
    }

    public function show(Budget $budget): JsonResponse
    {
        abort_unless(request()->user()->can('budgets.view'), 403);

        $tx = Transaction::query()->reportable()->where('type', 'expense')
            ->whereBetween('date', [$budget->start_date->toDateString(), $budget->end_date->toDateString()])
            ->when($budget->category_id, fn ($q) => $q->where('category_id', $budget->category_id))
            ->when($budget->department_id, fn ($q) => $q->where('department_id', $budget->department_id))
            ->with(['account', 'category'])->latest('date')->limit(50)->get();

        $daily = Transaction::query()->reportable()->where('type', 'expense')
            ->whereBetween('date', [$budget->start_date->toDateString(), $budget->end_date->toDateString()])
            ->when($budget->category_id, fn ($q) => $q->where('category_id', $budget->category_id))
            ->when($budget->department_id, fn ($q) => $q->where('department_id', $budget->department_id))
            ->selectRaw('date, SUM(amount) as total')->groupBy('date')->orderBy('date')->get()
            ->map(fn ($r) => ['date' => CarbonImmutable::parse($r->date)->toDateString(), 'total' => \App\Support\Money::str($r->total)]);

        return $this->ok(array_merge($this->present($budget->load(['category', 'department'])), [
            'transactions' => TransactionResource::collection($tx)->resolve(),
            'daily_spend' => $daily,
            'alerts' => $budget->alerts()->latest()->get(['level', 'utilization_percent', 'spent', 'created_at']),
        ]));
    }

    public function update(BudgetRequest $request, Budget $budget): JsonResponse
    {
        $data = $request->validated();
        [$start, $end] = $this->range($data['period_type'], $data['period'], 0);
        $original = $budget->getOriginal();

        $budget->fill(collect($data)->except(['period', 'repeat_months'])->all());
        $budget->forceFill([
            'start_date' => $start->toDateString(),
            'end_date' => $end->toDateString(),
            'alert_threshold' => $data['alert_threshold'] ?? $budget->alert_threshold,
        ])->save();

        // Limits changed: allow alerts to fire again against the new figures.
        $budget->alerts()->delete();
        $this->budgets->evaluate($budget);
        $this->audit->changes('budget.updated', $budget, $original);

        return $this->ok($this->present($budget->load(['category', 'department'])), 'Budget updated.');
    }

    public function destroy(Budget $budget): JsonResponse
    {
        abort_unless(request()->user()->can('budgets.manage'), 403);
        $this->audit->log('budget.deleted', $budget, ['name' => $budget->name, 'amount' => (string) $budget->amount]);
        $budget->delete();

        return $this->message('Budget deleted.');
    }

    private function present(Budget $b): array
    {
        return array_merge([
            'id' => $b->id,
            'name' => $b->name,
            'period_type' => $b->period_type,
            'period' => $b->period_type === 'yearly' ? $b->start_date->format('Y') : $b->start_date->format('Y-m'),
            'start_date' => $b->start_date->toDateString(),
            'end_date' => $b->end_date->toDateString(),
            'amount' => (string) $b->amount,
            'alert_threshold' => $b->alert_threshold,
            'hard_limit' => $b->hard_limit,
            'is_active' => $b->is_active,
            'notes' => $b->notes,
            'category' => $b->category ? ['id' => $b->category->id, 'name' => $b->category->name, 'color' => $b->category->color] : null,
            'department' => $b->department ? ['id' => $b->department->id, 'name' => $b->department->name] : null,
        ], $this->budgets->summary($b));
    }

    /** @return array{0: CarbonImmutable, 1: CarbonImmutable} */
    private function range(string $type, string $period, int $offset): array
    {
        if ($type === 'yearly') {
            $start = CarbonImmutable::create((int) $period, 1, 1);

            return [$start, $start->endOfYear()];
        }

        [$y, $m] = array_map('intval', explode('-', $period));
        $start = CarbonImmutable::create($y, $m, 1)->addMonthsNoOverflow($offset);

        return [$start, $start->endOfMonth()];
    }
}
