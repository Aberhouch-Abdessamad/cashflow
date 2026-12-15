<?php

namespace App\Http\Controllers\Api\V1;

use App\Exceptions\FinancialOperationException;
use App\Http\Controllers\Controller;
use App\Http\Requests\Operations\CustomerRequest;
use App\Http\Resources\CustomerResource;
use App\Http\Resources\InvoiceResource;
use App\Http\Resources\TransactionResource;
use App\Models\Customer;
use App\Models\Invoice;
use App\Services\AuditLogger;
use App\Support\Money;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class CustomerController extends Controller
{
    public function __construct(private AuditLogger $audit) {}

    public function index(Request $request): JsonResponse
    {
        abort_unless($request->user()->can('customers.view'), 403);

        $customers = Customer::query()
            ->when($request->query('search'), fn ($q, $s) => $q->where(fn ($w) => $w
                ->where('name', 'like', "%{$s}%")->orWhere('email', 'like', "%{$s}%")->orWhere('company_name', 'like', "%{$s}%")))
            ->when($request->has('active'), fn ($q) => $q->where('is_active', $request->boolean('active')))
            ->withCount('invoices')
            ->withSum(['invoices as outstanding_balance' => fn ($q) => $q->open()], 'balance_due')
            ->when($request->query('with_balance'), fn ($q) => $q->having('outstanding_balance', '>', 0))
            ->orderBy($request->query('sort') === 'balance' ? 'outstanding_balance' : 'name', $request->query('sort') === 'balance' ? 'desc' : 'asc')
            ->paginate($this->perPage());

        return $this->ok(CustomerResource::collection($customers));
    }

    /** Lightweight list for selects. */
    public function options(): JsonResponse
    {
        abort_unless(request()->user()->can('customers.view'), 403);

        return $this->ok(Customer::query()->where('is_active', true)->orderBy('name')->get(['id', 'name', 'email', 'currency', 'payment_terms']));
    }

    public function store(CustomerRequest $request): JsonResponse
    {
        $customer = Customer::query()->create($request->validated() + ['is_active' => true]);
        $this->audit->log('customer.created', $customer, [], $customer->only('name'));

        return $this->created(new CustomerResource($customer));
    }

    public function show(Customer $customer): JsonResponse
    {
        abort_unless(request()->user()->can('customers.view'), 403);

        $invoiceStats = Invoice::query()->where('customer_id', $customer->id)->where('status', '!=', Invoice::VOID)
            ->selectRaw('COUNT(*) as count, COALESCE(SUM(total),0) as invoiced, COALESCE(SUM(amount_paid),0) as paid')
            ->first();
        $outstanding = Invoice::query()->where('customer_id', $customer->id)->open()->sum('balance_due');
        $overdue = Invoice::query()->where('customer_id', $customer->id)->where('status', Invoice::OVERDUE)->sum('balance_due');

        return $this->ok(array_merge((new CustomerResource($customer))->resolve(), [
            'stats' => [
                'invoices_count' => (int) $invoiceStats->count,
                'total_invoiced' => Money::str($invoiceStats->invoiced),
                'total_paid' => Money::str($invoiceStats->paid),
                'outstanding_balance' => Money::str($outstanding ?: '0'),
                'overdue_balance' => Money::str($overdue ?: '0'),
            ],
        ]));
    }

    public function invoices(Customer $customer): JsonResponse
    {
        abort_unless(request()->user()->can('invoices.view'), 403);

        return $this->ok(InvoiceResource::collection(
            $customer->invoices()->latest('issue_date')->latest('id')->paginate($this->perPage())
        ));
    }

    public function payments(Customer $customer): JsonResponse
    {
        abort_unless(request()->user()->can('transactions.view'), 403);

        return $this->ok(TransactionResource::collection(
            \App\Models\Transaction::query()->where('customer_id', $customer->id)->with('account')->latest('date')->paginate($this->perPage())
        ));
    }

    public function update(CustomerRequest $request, Customer $customer): JsonResponse
    {
        $original = $customer->getOriginal();
        $customer->update($request->validated());
        $this->audit->changes('customer.updated', $customer, $original);

        return $this->ok(new CustomerResource($customer), 'Customer updated.');
    }

    public function destroy(Customer $customer): JsonResponse
    {
        abort_unless(request()->user()->can('customers.manage'), 403);

        if ($customer->invoices()->open()->exists()) {
            throw FinancialOperationException::field('customer', 'This customer has open invoices and cannot be archived.', 409);
        }

        $this->audit->log('customer.archived', $customer, $customer->only('name'));
        $customer->delete(); // soft delete keeps invoice history intact

        return $this->message('Customer archived.');
    }
}
