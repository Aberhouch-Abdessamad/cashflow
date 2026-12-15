<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\Intelligence\RecurringRequest;
use App\Models\RecurringTransaction;
use App\Services\AuditLogger;
use App\Services\RecurringService;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class RecurringController extends Controller
{
    public function __construct(private RecurringService $recurring, private AuditLogger $audit) {}

    public function index(Request $request): JsonResponse
    {
        abort_unless($request->user()->can('recurring.manage') || $request->user()->can('transactions.view'), 403);

        $items = RecurringTransaction::query()->with(['account', 'category', 'customer', 'supplier'])
            ->when($request->query('status'), fn ($q, $v) => $q->where('status', $v))
            ->when($request->query('type'), fn ($q, $v) => $q->where('type', $v))
            ->orderByRaw("FIELD(status, 'active', 'paused', 'completed')")
            ->orderBy('next_run_date')
            ->paginate($this->perPage(25));

        return $this->ok($items->through(fn ($r) => $this->present($r)));
    }

    public function store(RecurringRequest $request): JsonResponse
    {
        $rec = new RecurringTransaction;
        $rec->fill($request->validated());
        $rec->forceFill(['created_by' => $request->user()->id, 'status' => 'active']);
        $this->recurring->initialise($rec);
        $rec->save();

        $this->audit->log('recurring.created', $rec, [], ['name' => $rec->name, 'amount' => (string) $rec->amount, 'frequency' => $rec->frequency]);

        return $this->created($this->present($rec->load(['account', 'category'])), 'Recurring transaction scheduled.');
    }

    public function show(RecurringTransaction $recurring): JsonResponse
    {
        abort_unless(request()->user()->can('recurring.manage') || request()->user()->can('transactions.view'), 403);

        return $this->ok(array_merge($this->present($recurring->load(['account', 'category', 'customer', 'supplier'])), [
            'upcoming' => array_map(fn ($d) => $d->toDateString(), array_slice($this->recurring->upcoming($recurring, CarbonImmutable::today()->addYear()), 0, 6)),
            'executions' => $recurring->executions()->with('transaction:id,reference')->limit(50)->get()->map(fn ($e) => [
                'id' => $e->id,
                'scheduled_for' => $e->scheduled_for->toDateString(),
                'status' => $e->status,
                'attempts' => $e->attempts,
                'error' => $e->error,
                'executed_at' => $e->executed_at?->toIso8601String(),
                'transaction' => $e->transaction ? ['id' => $e->transaction->id, 'reference' => $e->transaction->reference] : null,
            ]),
        ]));
    }

    public function update(RecurringRequest $request, RecurringTransaction $recurring): JsonResponse
    {
        $original = $recurring->getOriginal();
        $data = $request->validated();
        unset($data['type']);
        $recurring->fill($data);

        if ($recurring->status !== 'paused') {
            $this->recurring->initialise($recurring);
        }
        $recurring->save();
        $this->audit->changes('recurring.updated', $recurring, $original);

        return $this->ok($this->present($recurring->load(['account', 'category'])), 'Recurring transaction updated.');
    }

    public function destroy(RecurringTransaction $recurring): JsonResponse
    {
        abort_unless(request()->user()->can('recurring.manage'), 403);

        // Posted transactions remain in the ledger; only the template is removed.
        $this->audit->log('recurring.deleted', $recurring, ['name' => $recurring->name]);
        $recurring->delete();

        return $this->message('Recurring transaction deleted. Already-posted transactions are kept.');
    }

    public function pause(RecurringTransaction $recurring): JsonResponse
    {
        abort_unless(request()->user()->can('recurring.manage'), 403);
        abort_if($recurring->status !== 'active', 409, 'Only active schedules can be paused.');
        $this->recurring->pause($recurring);

        return $this->ok($this->present($recurring), 'Paused.');
    }

    public function resume(RecurringTransaction $recurring): JsonResponse
    {
        abort_unless(request()->user()->can('recurring.manage'), 403);
        abort_if($recurring->status !== 'paused', 409, 'Only paused schedules can be resumed.');
        $this->recurring->resume($recurring);

        return $this->ok($this->present($recurring), 'Resumed. Missed periods while paused are skipped.');
    }

    /** Executes the currently due occurrence (if any) — same idempotent path as the scheduler. */
    public function runNow(RecurringTransaction $recurring): JsonResponse
    {
        abort_unless(request()->user()->can('recurring.manage'), 403);

        if ($recurring->status !== 'active' || ! $recurring->next_run_date || $recurring->next_run_date->isFuture()) {
            return $this->ok($this->present($recurring), 'Nothing is due yet. Next run: '.($recurring->next_run_date?->toDateString() ?? '—'));
        }

        $result = $this->recurring->execute($recurring, CarbonImmutable::parse($recurring->next_run_date));
        $recurring->refresh();

        return $this->ok($this->present($recurring), match ($result) {
            'success' => 'Transaction posted.',
            'failed' => 'Execution failed: '.$recurring->last_error,
            default => 'Already executed for this date.',
        });
    }

    private function present(RecurringTransaction $r): array
    {
        return [
            'id' => $r->id,
            'name' => $r->name,
            'type' => $r->type,
            'amount' => (string) $r->amount,
            'description' => $r->description,
            'frequency' => $r->frequency,
            'start_date' => $r->start_date?->toDateString(),
            'end_date' => $r->end_date?->toDateString(),
            'max_occurrences' => $r->max_occurrences,
            'next_run_date' => $r->next_run_date?->toDateString(),
            'last_run_date' => $r->last_run_date?->toDateString(),
            'occurrences_count' => $r->occurrences_count,
            'status' => $r->status,
            'failure_count' => $r->failure_count,
            'last_error' => $r->last_error,
            'financial_account_id' => $r->financial_account_id,
            'category_id' => $r->category_id,
            'customer_id' => $r->customer_id,
            'supplier_id' => $r->supplier_id,
            'department_id' => $r->department_id,
            'account' => $r->relationLoaded('account') && $r->account ? ['id' => $r->account->id, 'name' => $r->account->name, 'currency' => $r->account->currency] : null,
            'category' => $r->relationLoaded('category') && $r->category ? ['id' => $r->category->id, 'name' => $r->category->name, 'color' => $r->category->color] : null,
            'counterparty' => $r->relationLoaded('customer') && $r->customer ? $r->customer->name : ($r->relationLoaded('supplier') && $r->supplier ? $r->supplier->name : null),
        ];
    }
}
