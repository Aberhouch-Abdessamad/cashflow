<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\Finance\ReverseRequest;
use App\Http\Requests\Operations\InvoiceRequest;
use App\Http\Requests\Operations\RecordPaymentRequest;
use App\Http\Resources\InvoicePaymentResource;
use App\Http\Resources\InvoiceResource;
use App\Models\Invoice;
use App\Models\InvoicePayment;
use App\Services\AuditLogger;
use App\Services\InvoiceCalculator;
use App\Services\InvoiceService;
use App\Support\Money;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class InvoiceController extends Controller
{
    public function __construct(private InvoiceService $invoices, private AuditLogger $audit) {}

    public function index(Request $request): JsonResponse
    {
        abort_unless($request->user()->can('invoices.view'), 403);

        $base = fn () => Invoice::query()
            ->when($request->query('search'), fn ($q, $s) => $q->where(fn ($w) => $w
                ->where('number', 'like', "%{$s}%")
                ->orWhere('reference', 'like', "%{$s}%")
                ->orWhereHas('customer', fn ($c) => $c->where('name', 'like', "%{$s}%"))))
            ->when($request->query('customer_id'), fn ($q, $v) => $q->where('customer_id', $v))
            ->when($request->query('date_from'), fn ($q, $v) => $q->whereDate('issue_date', '>=', $v))
            ->when($request->query('date_to'), fn ($q, $v) => $q->whereDate('issue_date', '<=', $v));

        $query = $base()
            ->when($request->query('status'), fn ($q, $v) => $q->whereIn('status', explode(',', $v)))
            ->with('customer');

        $sort = in_array($request->query('sort'), ['issue_date', 'due_date', 'total', 'balance_due', 'number'], true) ? $request->query('sort') : 'issue_date';
        $query->orderBy($sort, $request->query('dir') === 'asc' ? 'asc' : 'desc')->orderByDesc('id');

        $stats = $base()->where('status', '!=', Invoice::VOID)->where('status', '!=', Invoice::DRAFT)
            ->selectRaw('COALESCE(SUM(total),0) as invoiced, COALESCE(SUM(amount_paid),0) as paid')
            ->selectRaw("COALESCE(SUM(CASE WHEN status IN ('sent','partially_paid','overdue') THEN balance_due ELSE 0 END),0) as outstanding")
            ->selectRaw("COALESCE(SUM(CASE WHEN status = 'overdue' THEN balance_due ELSE 0 END),0) as overdue")
            ->first();

        return $this->ok(InvoiceResource::collection($query->paginate($this->perPage())), meta: [
            'stats' => [
                'invoiced' => Money::str($stats->invoiced),
                'paid' => Money::str($stats->paid),
                'outstanding' => Money::str($stats->outstanding),
                'overdue' => Money::str($stats->overdue),
            ],
            'status_counts' => $base()->selectRaw('status, COUNT(*) as c')->groupBy('status')->pluck('c', 'status'),
        ]);
    }

    /** Preview totals (server-side math) without saving — used by the invoice editor. */
    public function preview(Request $request, InvoiceCalculator $calculator): JsonResponse
    {
        abort_unless($request->user()->can('invoices.manage'), 403);
        $data = $request->validate([
            'discount_type' => ['nullable', 'in:percent,fixed'],
            'discount_value' => ['nullable', 'numeric', 'gte:0'],
            'items' => ['required', 'array', 'max:200'],
            'items.*.description' => ['nullable', 'string'],
            'items.*.quantity' => ['required', 'numeric', 'gte:0'],
            'items.*.unit_price' => ['required', 'numeric', 'gte:0'],
            'items.*.discount_rate' => ['nullable', 'numeric', 'between:0,100'],
            'items.*.tax_rate' => ['nullable', 'numeric', 'between:0,100'],
        ]);

        $items = array_map(fn ($i) => $i + ['description' => $i['description'] ?? ''], $data['items']);

        return $this->ok($calculator->calculate($items, $data['discount_type'] ?? null, $data['discount_value'] ?? '0'));
    }

    public function store(InvoiceRequest $request): JsonResponse
    {
        $invoice = $this->invoices->create($request->validated(), $request->user());

        return $this->created(new InvoiceResource($invoice->load(['customer', 'items'])), "Invoice {$invoice->number} created.");
    }

    public function show(Invoice $invoice): JsonResponse
    {
        $this->authorize('view', $invoice);

        return $this->ok(new InvoiceResource($invoice->load(['customer', 'items', 'payments.account', 'payments.recorder', 'attachments', 'creator'])));
    }

    public function update(InvoiceRequest $request, Invoice $invoice): JsonResponse
    {
        $this->authorize('update', $invoice);
        $invoice = $this->invoices->update($invoice, $request->validated());

        return $this->ok(new InvoiceResource($invoice->load(['customer', 'items'])), 'Invoice updated.');
    }

    /** Draft invoices can be deleted (nothing posted yet); anything else must be voided. */
    public function destroy(Invoice $invoice): JsonResponse
    {
        $this->authorize('delete', $invoice);

        DB::transaction(function () use ($invoice) {
            $this->audit->log('invoice.deleted', $invoice, ['number' => $invoice->number, 'total' => (string) $invoice->total]);
            $invoice->items()->delete();
            $invoice->delete();
        });

        return $this->message('Draft invoice deleted.');
    }

    public function send(Request $request, Invoice $invoice): JsonResponse
    {
        $this->authorize('send', $invoice);
        $data = $request->validate([
            'email' => ['boolean'],
            'to' => ['nullable', 'email'],
            'message' => ['nullable', 'string', 'max:2000'],
        ]);

        $invoice = $this->invoices->send($invoice, (bool) ($data['email'] ?? true), $data['to'] ?? null, $data['message'] ?? null);

        return $this->ok(new InvoiceResource($invoice->load('customer')), ($data['email'] ?? true) ? 'Invoice emailed to the customer.' : 'Invoice marked as sent.');
    }

    public function void(Request $request, Invoice $invoice): JsonResponse
    {
        $this->authorize('void', $invoice);
        $data = $request->validate(['reason' => ['required', 'string', 'min:3', 'max:250']]);

        return $this->ok(new InvoiceResource($this->invoices->void($invoice, $data['reason'])->load('customer')), 'Invoice voided.');
    }

    public function duplicate(Request $request, Invoice $invoice): JsonResponse
    {
        abort_unless($request->user()->can('invoices.manage'), 403);
        $invoice->load('items');

        $copy = $this->invoices->create([
            'customer_id' => $invoice->customer_id,
            'issue_date' => today()->toDateString(),
            'due_date' => today()->addDays(max(0, (int) $invoice->issue_date->diffInDays($invoice->due_date)))->toDateString(),
            'discount_type' => $invoice->discount_type,
            'discount_value' => (string) $invoice->discount_value,
            'notes' => $invoice->notes,
            'terms' => $invoice->terms,
            'items' => $invoice->items->map(fn ($i) => $i->only(['description', 'quantity', 'unit_price', 'discount_rate', 'tax_rate']))->all(),
        ], $request->user());

        return $this->created(new InvoiceResource($copy->load(['customer', 'items'])), "Duplicated as {$copy->number}.");
    }

    public function pdf(Invoice $invoice)
    {
        $this->authorize('view', $invoice);

        return response($this->invoices->pdf($invoice), 200, [
            'Content-Type' => 'application/pdf',
            'Content-Disposition' => 'attachment; filename="'.$invoice->number.'.pdf"',
        ]);
    }

    public function payments(Invoice $invoice): JsonResponse
    {
        $this->authorize('view', $invoice);

        return $this->ok(InvoicePaymentResource::collection($invoice->payments()->with(['account', 'recorder'])->get()));
    }

    public function recordPayment(RecordPaymentRequest $request, Invoice $invoice): JsonResponse
    {
        $payment = $this->invoices->recordPayment($invoice, $request->validated(), $request->user());

        return $this->created([
            'payment' => (new InvoicePaymentResource($payment->load('account')))->resolve(),
            'invoice' => (new InvoiceResource($invoice->refresh()->load('customer')))->resolve(),
        ], 'Payment recorded.');
    }

    public function reversePayment(ReverseRequest $request, Invoice $invoice, InvoicePayment $payment): JsonResponse
    {
        abort_unless($payment->invoice_id === $invoice->id, 404);
        $this->invoices->reversePayment($payment, $request->input('reason'));

        return $this->ok(new InvoiceResource($invoice->refresh()->load(['customer', 'payments.account'])), 'Payment reversed.');
    }
}
