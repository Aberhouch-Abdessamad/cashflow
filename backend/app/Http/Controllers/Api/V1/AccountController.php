<?php

namespace App\Http\Controllers\Api\V1;

use App\Exceptions\FinancialOperationException;
use App\Http\Controllers\Controller;
use App\Http\Requests\Finance\AdjustBalanceRequest;
use App\Http\Requests\Finance\ReconcileRequest;
use App\Http\Requests\Finance\StoreAccountRequest;
use App\Http\Requests\Finance\UpdateAccountRequest;
use App\Http\Resources\FinancialAccountResource;
use App\Http\Resources\ReconciliationResource;
use App\Http\Resources\TransactionResource;
use App\Models\FinancialAccount;
use App\Models\JournalEntry;
use App\Services\Accounting\TransactionJournalizer;
use App\Services\AuditLogger;
use App\Services\LedgerService;
use App\Services\PlanLimitService;
use App\Services\ReconciliationService;
use App\Support\CurrentCompany;
use App\Support\Money;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\DB;
use Illuminate\Http\Request;

class AccountController extends Controller
{
    public function __construct(
        private AuditLogger $audit,
        private LedgerService $ledger,
        private PlanLimitService $limits,
        private CurrentCompany $current,
    ) {}

    public function index(Request $request): JsonResponse
    {
        $accounts = FinancialAccount::query()
            ->when($request->query('type'), fn ($q, $t) => $q->where('type', $t))
            ->when($request->has('active'), fn ($q) => $q->where('is_active', $request->boolean('active')))
            ->withCount('transactions')
            ->orderByDesc('is_active')->orderBy('name')
            ->get();

        $totals = $accounts->where('is_active', true)->groupBy('currency')->map(
            fn ($group) => Money::str(Money::add(...$group->pluck('current_balance')->all()))
        );

        return $this->ok(FinancialAccountResource::collection($accounts), meta: ['totals_by_currency' => $totals]);
    }

    public function store(StoreAccountRequest $request): JsonResponse
    {
        $this->limits->ensureCanAddAccount($this->current->require()->loadMissing('subscription.plan'));

        $data = $request->validated();
        $opening = Money::str($data['opening_balance'] ?? '0');

        $account = DB::transaction(function () use ($data, $opening) {
            $account = new FinancialAccount;
            $account->fill($data);
            $account->forceFill([
                'opening_balance' => $opening,
                'current_balance' => $opening,
                'opening_date' => $data['opening_date'],
                'account_number_last4' => ! empty($data['account_number']) ? substr(preg_replace('/\s+/', '', $data['account_number']), -4) : null,
                'is_active' => true,
            ])->save();

            // With accounting on, the opening balance becomes a journal against opening-balance equity.
            app(TransactionJournalizer::class)->openingBalance($account);

            return $account;
        });

        $this->audit->log('account.created', $account, [], ['name' => $account->name, 'opening_balance' => $opening, 'currency' => $account->currency]);

        return $this->created(new FinancialAccountResource($account), 'Account created.');
    }

    public function show(FinancialAccount $account): JsonResponse
    {
        abort_unless(request()->user()->can('accounts.view'), 403);
        $account->loadCount('transactions');

        $stats = $account->transactions()
            ->where('status', 'posted')
            ->whereBetween('date', [now()->startOfMonth()->toDateString(), now()->toDateString()])
            ->selectRaw("COALESCE(SUM(CASE WHEN direction='in' THEN amount ELSE 0 END),0) as inflow, COALESCE(SUM(CASE WHEN direction='out' THEN amount ELSE 0 END),0) as outflow")
            ->first();

        return $this->ok(array_merge((new FinancialAccountResource($account))->resolve(), [
            'month_inflow' => Money::str($stats->inflow ?? '0'),
            'month_outflow' => Money::str($stats->outflow ?? '0'),
            'integrity_ok' => Money::cmp($this->ledger->computedBalance($account), $account->current_balance) === 0,
        ]));
    }

    public function update(UpdateAccountRequest $request, FinancialAccount $account): JsonResponse
    {
        $original = $account->getOriginal();
        $data = $request->validated();
        $account->fill($data);
        if (array_key_exists('account_number', $data)) {
            $account->account_number_last4 = $data['account_number'] ? substr(preg_replace('/\s+/', '', $data['account_number']), -4) : null;
        }
        if (array_key_exists('is_active', $data)) {
            $account->is_active = (bool) $data['is_active'];
        }
        $account->save();
        $this->audit->changes('account.updated', $account, $original);

        return $this->ok(new FinancialAccountResource($account), 'Account updated.');
    }

    /** Accounts with ledger history cannot be deleted — they can only be deactivated. */
    public function destroy(FinancialAccount $account): JsonResponse
    {
        abort_unless(request()->user()->can('accounts.manage'), 403);

        if ($account->transactions()->exists()) {
            throw FinancialOperationException::field('account', 'This account has transaction history and cannot be deleted. Deactivate it instead.', 409);
        }
        if (JournalEntry::query()->where('source_type', $account->getMorphClass())->where('source_id', $account->id)->exists()) {
            throw FinancialOperationException::field('account', 'This account has an opening-balance journal entry and cannot be deleted. Deactivate it instead.', 409);
        }

        $this->audit->log('account.deleted', $account, $account->only(['name', 'currency', 'opening_balance']));
        $account->delete();

        return $this->message('Account deleted.');
    }

    /** Account history (running balance per entry). */
    public function history(Request $request, FinancialAccount $account): JsonResponse
    {
        abort_unless($request->user()->can('transactions.view'), 403);

        $tx = $account->transactions()
            ->with(['category', 'creator'])
            ->when($request->query('date_from'), fn ($q, $d) => $q->whereDate('date', '>=', $d))
            ->when($request->query('date_to'), fn ($q, $d) => $q->whereDate('date', '<=', $d))
            ->orderByDesc('id')
            ->paginate($this->perPage(20));

        return $this->ok(TransactionResource::collection($tx));
    }

    public function reconcile(ReconcileRequest $request, FinancialAccount $account, ReconciliationService $service): JsonResponse
    {
        $rec = $service->reconcile(
            $account,
            $request->input('statement_date'),
            Money::str($request->input('statement_balance')),
            $request->boolean('create_adjustment'),
            $request->input('notes'),
        );

        $msg = match ($rec->status) {
            'balanced' => 'Account is balanced with the statement.',
            'adjusted' => 'Difference posted as an adjustment entry. Account reconciled.',
            default => 'Discrepancy recorded. Review the difference before adjusting.',
        };

        return $this->created(new ReconciliationResource($rec->load('reconciler')), $msg);
    }

    public function reconciliations(FinancialAccount $account): JsonResponse
    {
        abort_unless(request()->user()->can('accounts.view'), 403);

        return $this->ok(ReconciliationResource::collection(
            $account->reconciliations()->with(['reconciler', 'account'])->latest('statement_date')->latest('id')->paginate($this->perPage())
        ));
    }

    public function adjust(AdjustBalanceRequest $request, FinancialAccount $account): JsonResponse
    {
        $tx = $this->ledger->adjustTo($account, Money::str($request->input('target_balance')), $request->input('reason'));

        return $this->ok([
            'account' => (new FinancialAccountResource($account->refresh()))->resolve(),
            'transaction' => $tx ? (new TransactionResource($tx))->resolve() : null,
        ], $tx ? 'Balance adjusted.' : 'Balance already matches — no adjustment needed.');
    }
}
