<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\Finance\ReverseRequest;
use App\Http\Requests\Finance\StoreTransactionRequest;
use App\Http\Resources\AttachmentResource;
use App\Http\Resources\TransactionResource;
use App\Models\Transaction;
use App\Services\AttachmentService;
use App\Services\AuditLogger;
use App\Services\BudgetService;
use App\Services\LedgerService;
use App\Services\ReversalService;
use App\Support\Money;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class TransactionController extends Controller
{
    public function __construct(
        private LedgerService $ledger,
        private AttachmentService $attachments,
        private AuditLogger $audit,
    ) {}

    public function index(Request $request): JsonResponse
    {
        abort_unless($request->user()->can('transactions.view'), 403);

        $query = $this->filtered($request)->with(['account', 'category', 'customer', 'supplier'])->withCount('attachments');

        $sort = in_array($request->query('sort'), ['date', 'amount', 'created_at'], true) ? $request->query('sort') : 'date';
        $dir = $request->query('direction_sort') === 'asc' ? 'asc' : 'desc';
        $query->orderBy($sort, $dir)->orderBy('id', $dir);

        $summary = $this->filtered($request)
            ->where('status', 'posted')
            ->selectRaw("COALESCE(SUM(CASE WHEN type='income' THEN amount ELSE 0 END),0) as income")
            ->selectRaw("COALESCE(SUM(CASE WHEN type='expense' THEN amount ELSE 0 END),0) as expense")
            ->first();

        return $this->ok(TransactionResource::collection($query->paginate($this->perPage(20))), meta: [
            'summary' => [
                'income' => Money::str($summary->income ?? '0'),
                'expense' => Money::str($summary->expense ?? '0'),
                'net' => Money::str(Money::sub($summary->income ?? '0', $summary->expense ?? '0')),
            ],
        ]);
    }

    public function store(StoreTransactionRequest $request, BudgetService $budgets): JsonResponse
    {
        $data = $request->validated();

        $tx = DB::transaction(function () use ($data, $request) {
            $tx = $this->ledger->post(
                (int) $data['financial_account_id'],
                $data['type'],
                $data['type'] === 'income' ? Transaction::IN : Transaction::OUT,
                Money::str($data['amount']),
                [
                    'category_id' => $data['category_id'] ?? null,
                    'department_id' => $data['department_id'] ?? null,
                    'customer_id' => $data['customer_id'] ?? null,
                    'supplier_id' => $data['supplier_id'] ?? null,
                    'tax_amount' => $data['tax_amount'] ?? '0',
                    'date' => $data['date'],
                    'description' => $data['description'] ?? null,
                    'payment_method' => $data['payment_method'] ?? null,
                ],
            );

            foreach ($request->file('attachments', []) as $file) {
                $this->attachments->store($tx, $file);
            }

            $this->audit->log("transaction.{$tx->type}_recorded", $tx, [], [
                'reference' => $tx->reference, 'amount' => (string) $tx->amount, 'account_id' => $tx->financial_account_id,
            ]);

            return $tx;
        });

        if ($tx->type === Transaction::TYPE_EXPENSE) {
            $budgets->checkAlertsFor($tx->company_id, $tx->date->toDateString());
        }

        return $this->created(new TransactionResource($tx->load(['account', 'category', 'attachments'])), 'Transaction recorded.');
    }

    public function show(Transaction $transaction): JsonResponse
    {
        abort_unless(request()->user()->can('transactions.view'), 403);

        return $this->ok(new TransactionResource($transaction->load([
            'account', 'category', 'department', 'customer', 'supplier', 'creator', 'attachments.uploader',
        ])));
    }

    public function reverse(ReverseRequest $request, Transaction $transaction, ReversalService $reversals): JsonResponse
    {
        $reversals->reverse($transaction, $request->input('reason'));

        return $this->ok(new TransactionResource($transaction->refresh()->load(['account', 'category'])), 'Transaction reversed.');
    }

    public function uploadAttachment(Request $request, Transaction $transaction): JsonResponse
    {
        abort_unless($request->user()->can('transactions.create'), 403);
        $request->validate([
            'file' => ['required', 'file', 'max:'.config('flowcash.uploads.max_kb'), 'mimes:'.implode(',', config('flowcash.uploads.mimes'))],
        ]);

        $attachment = $this->attachments->store($transaction, $request->file('file'));
        $this->audit->log('attachment.uploaded', $transaction, [], ['file' => $attachment->original_name]);

        return $this->created(new AttachmentResource($attachment), 'File attached.');
    }

    private function filtered(Request $request): Builder
    {
        return Transaction::query()
            ->when($request->query('search'), function ($q, $s) {
                $q->where(fn ($w) => $w->where('reference', 'like', "%{$s}%")->orWhere('description', 'like', "%{$s}%"));
            })
            ->when($request->query('type'), fn ($q, $v) => $q->whereIn('type', (array) explode(',', $v)))
            ->when($request->query('direction'), fn ($q, $v) => $q->where('direction', $v))
            ->when($request->query('status'), fn ($q, $v) => $q->where('status', $v))
            ->when($request->query('account_id'), fn ($q, $v) => $q->where('financial_account_id', $v))
            ->when($request->query('category_id'), fn ($q, $v) => $q->where('category_id', $v))
            ->when($request->query('department_id'), fn ($q, $v) => $q->where('department_id', $v))
            ->when($request->query('customer_id'), fn ($q, $v) => $q->where('customer_id', $v))
            ->when($request->query('supplier_id'), fn ($q, $v) => $q->where('supplier_id', $v))
            ->when($request->query('date_from'), fn ($q, $v) => $q->whereDate('date', '>=', $v))
            ->when($request->query('date_to'), fn ($q, $v) => $q->whereDate('date', '<=', $v))
            ->when(is_numeric($request->query('amount_min')), fn ($q) => $q->where('amount', '>=', (string) $request->query('amount_min')))
            ->when(is_numeric($request->query('amount_max')), fn ($q) => $q->where('amount', '<=', (string) $request->query('amount_max')));
    }
}
