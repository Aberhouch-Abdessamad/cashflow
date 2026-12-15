<?php

namespace App\Http\Controllers\Api\V1;

use App\Exceptions\FinancialOperationException;
use App\Http\Controllers\Controller;
use App\Http\Requests\Accounting\JournalEntryRequest;
use App\Http\Requests\Accounting\LedgerAccountRequest;
use App\Http\Resources\JournalEntryResource;
use App\Http\Resources\LedgerAccountResource;
use App\Models\AccountingPeriod;
use App\Models\Company;
use App\Models\JournalEntry;
use App\Models\LedgerAccount;
use App\Services\Accounting\AccountingReportService;
use App\Services\Accounting\AccountingService;
use App\Services\Accounting\JournalService;
use App\Services\Accounting\PeriodService;
use App\Services\AuditLogger;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * Double-entry accounting: setup, chart of accounts, journals, periods and statements.
 * Every endpoint except status/enable requires accounting to be turned on.
 */
class AccountingController extends Controller
{
    public function __construct(
        private AccountingService $accounting,
        private JournalService $journals,
        private PeriodService $periods,
        private AccountingReportService $reports,
        private AuditLogger $audit,
    ) {}

    // ------------------------------------------------------------------ setup

    public function status(Request $request): JsonResponse
    {
        abort_unless($request->user()->can('accounting.view') || $request->user()->can('accounting.setup'), 403);
        $company = current_company();

        return $this->ok([
            'enabled' => (bool) $company->accounting_enabled,
            'enabled_at' => $company->accounting_enabled_at?->toIso8601String(),
            'currency' => $company->currency,
            'fiscal_year_start' => $company->fiscal_year_start,
            'basis' => 'cash',
            'counts' => $company->accounting_enabled ? [
                'accounts' => LedgerAccount::query()->count(),
                'journals' => JournalEntry::query()->whereIn('status', [JournalEntry::POSTED, JournalEntry::REVERSED])->count(),
                'drafts' => JournalEntry::query()->where('status', JournalEntry::DRAFT)->count(),
                'closed_periods' => AccountingPeriod::query()->where('status', 'closed')->count(),
            ] : null,
        ]);
    }

    public function enable(Request $request): JsonResponse
    {
        abort_unless($request->user()->can('accounting.setup'), 403);
        $result = $this->accounting->enable(current_company(), $request->user()->id);

        return $this->ok($result, "Accounting is on. {$result['journals']} journal entries were created from your existing records.");
    }

    // ------------------------------------------------------------------ chart of accounts

    public function accounts(Request $request): JsonResponse
    {
        $this->guard($request, 'accounting.view');
        $balances = $this->reports->balances(current_company());
        $accounts = LedgerAccount::query()
            ->when($request->query('type'), fn ($q, $t) => $q->where('type', $t))
            ->when($request->boolean('active_only'), fn ($q) => $q->where('is_active', true))
            ->orderBy('code')->get()
            ->each(fn ($a) => $a->balance = $balances->get($a->id, '0.00'));

        return $this->ok(LedgerAccountResource::collection($accounts));
    }

    public function storeAccount(LedgerAccountRequest $request): JsonResponse
    {
        $this->guard($request, 'accounting.setup');
        $account = new LedgerAccount;
        $account->fill($request->validated());
        $account->forceFill(['is_system' => false, 'is_active' => $request->boolean('is_active', true)])->save();
        $this->audit->log('ledger_account.created', $account, [], $account->only(['code', 'name', 'type']));

        return $this->created(new LedgerAccountResource($account), 'Account added to the chart.');
    }

    public function updateAccount(LedgerAccountRequest $request, LedgerAccount $ledgerAccount): JsonResponse
    {
        $this->guard($request, 'accounting.setup');
        $data = $request->validated();
        if ($ledgerAccount->is_system && array_key_exists('is_active', $data) && ! $data['is_active']) {
            throw FinancialOperationException::field('is_active', 'System accounts are used for automatic postings and cannot be deactivated.');
        }
        $original = $ledgerAccount->getOriginal();
        $ledgerAccount->fill($data)->save();
        $this->audit->changes('ledger_account.updated', $ledgerAccount, $original);

        return $this->ok(new LedgerAccountResource($ledgerAccount), 'Account updated.');
    }

    // ------------------------------------------------------------------ journals

    public function journals(Request $request): JsonResponse
    {
        $this->guard($request, 'accounting.view');
        $q = JournalEntry::query()->with(['creator:id,name'])
            ->when($request->query('status'), fn ($q, $s) => $q->whereIn('status', explode(',', $s)))
            ->when($request->query('origin'), fn ($q, $o) => $q->whereIn('origin', explode(',', $o)))
            ->when($request->query('date_from'), fn ($q, $d) => $q->whereDate('date', '>=', $d))
            ->when($request->query('date_to'), fn ($q, $d) => $q->whereDate('date', '<=', $d))
            ->when($request->query('ledger_account_id'), fn ($q, $id) => $q->whereHas('lines', fn ($l) => $l->where('ledger_account_id', $id)))
            ->when($request->query('search'), function ($q, $s) {
                $like = '%'.str_replace(['%', '_'], ['\%', '\_'], $s).'%';
                $q->where(fn ($w) => $w->where('number', 'like', $like)->orWhere('memo', 'like', $like)->orWhere('reference', 'like', $like));
            })
            ->orderByDesc('date')->orderByDesc('id');

        return $this->ok(JournalEntryResource::collection($q->paginate($this->perPage(20))));
    }

    public function showJournal(Request $request, JournalEntry $journal): JsonResponse
    {
        $this->guard($request, 'accounting.view');

        return $this->ok(new JournalEntryResource($journal->load(['lines.account', 'reversalOf', 'reversedBy', 'creator:id,name', 'poster:id,name'])));
    }

    public function storeJournal(JournalEntryRequest $request): JsonResponse
    {
        $this->guard($request, 'accounting.manage');
        $data = $request->validated();
        $post = $request->boolean('post');
        if ($post) {
            abort_unless($request->user()->can('accounting.post'), 403, 'You can save drafts but not post them.');
        }

        $entry = DB::transaction(function () use ($data, $post, $request) {
            $entry = $this->journals->createDraft(current_company(), $data, $request->user()->id);

            return $post ? $this->journals->post($entry, $request->user()->id) : $entry;
        });

        return $this->created(new JournalEntryResource($entry->load('lines.account')), $post ? "Entry {$entry->number} posted." : "Draft {$entry->number} saved.");
    }

    public function updateJournal(JournalEntryRequest $request, JournalEntry $journal): JsonResponse
    {
        $this->guard($request, 'accounting.manage');
        if ($journal->origin !== 'manual') {
            throw FinancialOperationException::field('status', 'Only manual entries can be edited.', 409);
        }
        $entry = $this->journals->updateDraft($journal, $request->validated());

        return $this->ok(new JournalEntryResource($entry->load('lines.account')), "Draft {$entry->number} updated.");
    }

    public function postJournal(Request $request, JournalEntry $journal): JsonResponse
    {
        $this->guard($request, 'accounting.post');
        $entry = $this->journals->post($journal, $request->user()->id);

        return $this->ok(new JournalEntryResource($entry->load('lines.account')), "Entry {$entry->number} posted.");
    }

    public function reverseJournal(Request $request, JournalEntry $journal): JsonResponse
    {
        $this->guard($request, 'accounting.post');
        $data = $request->validate([
            'reason' => ['required', 'string', 'min:3', 'max:250'],
            'date' => ['nullable', 'date'],
        ]);
        $reversal = $this->journals->reverse($journal, $data['reason'], $request->user()->id, $data['date'] ?? null);

        return $this->ok(new JournalEntryResource($reversal->load('lines.account')), "Entry {$journal->number} reversed by {$reversal->number}.");
    }

    public function voidJournal(Request $request, JournalEntry $journal): JsonResponse
    {
        $this->guard($request, 'accounting.manage');
        $entry = $this->journals->void($journal, $request->user()->id);

        return $this->ok(new JournalEntryResource($entry), "Draft {$entry->number} voided.");
    }

    // ------------------------------------------------------------------ periods

    public function periods(Request $request): JsonResponse
    {
        $this->guard($request, 'accounting.view');
        $items = AccountingPeriod::query()->with(['closer:id,name', 'reopener:id,name'])
            ->when($request->query('year'), fn ($q, $y) => $q->whereYear('start_date', $y))
            ->orderByDesc('start_date')->get();

        return $this->ok($items->map(fn (AccountingPeriod $p) => [
            'id' => $p->id,
            'name' => $p->name,
            'start_date' => $p->start_date->toDateString(),
            'end_date' => $p->end_date->toDateString(),
            'status' => $p->status,
            'closed_at' => $p->closed_at?->toIso8601String(),
            'closed_by' => $p->closer?->name,
            'reopened_at' => $p->reopened_at?->toIso8601String(),
            'reopened_by' => $p->reopener?->name,
            'reopen_reason' => $p->reopen_reason,
        ]));
    }

    public function createYear(Request $request): JsonResponse
    {
        $this->guard($request, 'accounting.setup');
        $data = $request->validate(['date' => ['required', 'date']]);
        $this->periods->ensureFiscalYear(current_company(), CarbonImmutable::parse($data['date']));

        return $this->message('Fiscal-year periods are ready.');
    }

    public function closePeriod(Request $request, AccountingPeriod $period): JsonResponse
    {
        $this->guard($request, 'accounting.close_periods');
        $p = $this->periods->close($period, $request->user()->id);

        return $this->ok(['id' => $p->id, 'status' => $p->status], "{$p->name} is closed.");
    }

    public function reopenPeriod(Request $request, AccountingPeriod $period): JsonResponse
    {
        $this->guard($request, 'accounting.reopen_periods');
        $data = $request->validate(['reason' => ['required', 'string', 'min:3', 'max:250']]);
        $p = $this->periods->reopen($period, $request->user()->id, $data['reason']);

        return $this->ok(['id' => $p->id, 'status' => $p->status], "{$p->name} is open again.");
    }

    // ------------------------------------------------------------------ statements

    public function trialBalance(Request $request): JsonResponse
    {
        $this->guard($request, 'accounting.view');
        $asOf = $request->validate(['as_of' => ['nullable', 'date']])['as_of'] ?? now()->toDateString();

        return $this->ok($this->reports->trialBalance(current_company(), $asOf));
    }

    public function balanceSheet(Request $request): JsonResponse
    {
        $this->guard($request, 'accounting.view');
        $asOf = $request->validate(['as_of' => ['nullable', 'date']])['as_of'] ?? now()->toDateString();

        return $this->ok($this->reports->balanceSheet(current_company(), $asOf));
    }

    public function profitAndLoss(Request $request): JsonResponse
    {
        $this->guard($request, 'accounting.view');
        $data = $request->validate(['from' => ['nullable', 'date'], 'to' => ['nullable', 'date', 'after_or_equal:from']]);
        $from = $data['from'] ?? now()->startOfYear()->toDateString();
        $to = $data['to'] ?? now()->toDateString();

        return $this->ok($this->reports->profitAndLoss(current_company(), $from, $to));
    }

    public function generalLedger(Request $request, LedgerAccount $ledgerAccount): JsonResponse
    {
        $this->guard($request, 'accounting.view');
        $data = $request->validate(['from' => ['nullable', 'date'], 'to' => ['nullable', 'date', 'after_or_equal:from']]);
        $from = $data['from'] ?? now()->startOfYear()->toDateString();
        $to = $data['to'] ?? now()->toDateString();

        return $this->ok($this->reports->generalLedger(current_company(), $ledgerAccount, $from, $to));
    }

    private function guard(Request $request, string $permission): Company
    {
        abort_unless($request->user()->can($permission), 403);
        $company = current_company();
        if (! $company->accounting_enabled) {
            throw FinancialOperationException::field('accounting', 'Accounting is not turned on for this company.', 409);
        }

        return $company;
    }
}
