<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\Finance\ReverseRequest;
use App\Http\Requests\Operations\ExpenseRequest;
use App\Http\Requests\Operations\ProcessExpenseRequest;
use App\Http\Resources\AttachmentResource;
use App\Http\Resources\ExpenseResource;
use App\Models\Expense;
use App\Services\AttachmentService;
use App\Services\ExpenseService;
use App\Support\Money;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class ExpenseController extends Controller
{
    public function __construct(private ExpenseService $expenses) {}

    public function index(Request $request): JsonResponse
    {
        $user = $request->user();
        $seeAll = $user->can('expenses.view_all') || $user->can('expenses.approve') || $user->can('expenses.process');
        abort_unless($seeAll || $user->can('expenses.submit'), 403);

        $base = fn () => Expense::query()
            ->when(! $seeAll || $request->boolean('mine'), fn ($q) => $q->where('requested_by', $user->id))
            ->when($request->query('search'), fn ($q, $s) => $q->where(fn ($w) => $w
                ->where('reference', 'like', "%{$s}%")->orWhere('title', 'like', "%{$s}%")->orWhere('vendor_invoice_number', 'like', "%{$s}%")))
            ->when($request->query('supplier_id'), fn ($q, $v) => $q->where('supplier_id', $v))
            ->when($request->query('category_id'), fn ($q, $v) => $q->where('category_id', $v))
            ->when($request->query('department_id'), fn ($q, $v) => $q->where('department_id', $v))
            ->when($request->query('date_from'), fn ($q, $v) => $q->whereDate('expense_date', '>=', $v))
            ->when($request->query('date_to'), fn ($q, $v) => $q->whereDate('expense_date', '<=', $v));

        $items = $base()
            ->when($request->query('status'), fn ($q, $v) => $q->whereIn('status', explode(',', $v)))
            ->with(['requester', 'supplier', 'category', 'department'])
            ->withCount('attachments')
            ->latest('expense_date')->latest('id')
            ->paginate($this->perPage());

        $totals = $base()->selectRaw('status, COUNT(*) as c, COALESCE(SUM(amount),0) as total')->groupBy('status')->get()
            ->mapWithKeys(fn ($r) => [$r->status => ['count' => (int) $r->c, 'total' => Money::str($r->total)]]);

        return $this->ok(ExpenseResource::collection($items), meta: ['by_status' => $totals]);
    }

    public function store(ExpenseRequest $request): JsonResponse
    {
        $data = collect($request->validated())->except(['receipts', 'confirm_duplicate'])->all();
        $expense = $this->expenses->submit($data, $request->user(), $request->file('receipts', []), $request->boolean('confirm_duplicate'));

        return $this->created(new ExpenseResource($expense->load(['requester', 'supplier', 'category', 'attachments'])), "Expense {$expense->reference} submitted for approval.");
    }

    public function show(Expense $expense): JsonResponse
    {
        $this->authorize('view', $expense);

        return $this->ok(new ExpenseResource($expense->load([
            'requester', 'supplier', 'category', 'department', 'approver', 'rejecter', 'processor', 'account', 'attachments.uploader',
        ])));
    }

    public function update(ExpenseRequest $request, Expense $expense): JsonResponse
    {
        $this->authorize('update', $expense);
        $data = collect($request->validated())->except(['receipts', 'confirm_duplicate'])->all();
        $expense = $this->expenses->update($expense, $data);

        foreach ($request->file('receipts', []) as $file) {
            app(AttachmentService::class)->store($expense, $file);
        }

        return $this->ok(new ExpenseResource($expense->load(['requester', 'supplier', 'category', 'attachments'])), 'Expense updated.');
    }

    public function approve(Request $request, Expense $expense): JsonResponse
    {
        $this->authorize('approve', $expense);

        return $this->ok(new ExpenseResource($this->expenses->approve($expense, $request->user())->load(['requester', 'approver'])), 'Expense approved.');
    }

    public function reject(Request $request, Expense $expense): JsonResponse
    {
        $this->authorize('approve', $expense);
        $data = $request->validate(['reason' => ['required', 'string', 'min:3', 'max:500']]);

        return $this->ok(new ExpenseResource($this->expenses->reject($expense, $request->user(), $data['reason'])->load(['requester', 'rejecter'])), 'Expense rejected.');
    }

    public function process(ProcessExpenseRequest $request, Expense $expense): JsonResponse
    {
        $this->authorize('process', $expense);
        $expense = $this->expenses->process(
            $expense,
            $request->user(),
            (int) $request->input('financial_account_id'),
            $request->input('payment_date'),
            $request->input('method'),
        );

        return $this->ok(new ExpenseResource($expense->load(['requester', 'processor', 'account'])), 'Expense paid and recorded in the ledger.');
    }

    public function cancel(Request $request, Expense $expense): JsonResponse
    {
        $this->authorize('cancel', $expense);

        return $this->ok(new ExpenseResource($this->expenses->cancel($expense, $request->user())), 'Expense cancelled.');
    }

    public function reversePayment(ReverseRequest $request, Expense $expense): JsonResponse
    {
        abort_unless($request->user()->can('expenses.process'), 403);

        return $this->ok(new ExpenseResource($this->expenses->reversePayment($expense, $request->input('reason'))), 'Payment reversed. The expense is back to approved.');
    }

    public function uploadReceipt(Request $request, Expense $expense, AttachmentService $attachments): JsonResponse
    {
        abort_unless($request->user()->can('update', $expense) || $request->user()->can('expenses.process'), 403);
        $request->validate(['file' => ['required', 'file', 'max:'.config('flowcash.uploads.max_kb'), 'mimes:pdf,jpg,jpeg,png,webp,heic']]);

        return $this->created(new AttachmentResource($attachments->store($expense, $request->file('file'))), 'Receipt uploaded.');
    }
}
