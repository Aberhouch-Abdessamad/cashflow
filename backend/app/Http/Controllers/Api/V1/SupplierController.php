<?php

namespace App\Http\Controllers\Api\V1;

use App\Exceptions\FinancialOperationException;
use App\Http\Controllers\Controller;
use App\Http\Requests\Operations\SupplierRequest;
use App\Http\Resources\ExpenseResource;
use App\Http\Resources\SupplierResource;
use App\Models\Expense;
use App\Models\Supplier;
use App\Services\AuditLogger;
use App\Support\Money;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class SupplierController extends Controller
{
    public function __construct(private AuditLogger $audit) {}

    public function index(Request $request): JsonResponse
    {
        abort_unless($request->user()->can('suppliers.view'), 403);

        $suppliers = Supplier::query()
            ->when($request->query('search'), fn ($q, $s) => $q->where(fn ($w) => $w
                ->where('name', 'like', "%{$s}%")->orWhere('email', 'like', "%{$s}%")->orWhere('contact_person', 'like', "%{$s}%")))
            ->when($request->has('active'), fn ($q) => $q->where('is_active', $request->boolean('active')))
            ->withCount('expenses')
            ->withSum(['expenses as outstanding_liabilities' => fn ($q) => $q->where('status', Expense::APPROVED)], 'amount')
            ->withSum(['expenses as total_paid' => fn ($q) => $q->where('status', Expense::PAID)], 'amount')
            ->orderBy('name')
            ->paginate($this->perPage());

        return $this->ok(SupplierResource::collection($suppliers));
    }

    public function options(): JsonResponse
    {
        abort_unless(request()->user()->can('suppliers.view') || request()->user()->can('expenses.submit'), 403);

        return $this->ok(Supplier::query()->where('is_active', true)->orderBy('name')->get(['id', 'name']));
    }

    public function store(SupplierRequest $request): JsonResponse
    {
        $supplier = Supplier::query()->create($request->validated() + ['is_active' => true]);
        $this->audit->log('supplier.created', $supplier, [], $supplier->only('name'));

        return $this->created(new SupplierResource($supplier));
    }

    public function show(Supplier $supplier): JsonResponse
    {
        abort_unless(request()->user()->can('suppliers.view'), 403);

        $base = Expense::query()->where('supplier_id', $supplier->id);

        return $this->ok(array_merge((new SupplierResource($supplier))->resolve(), [
            'stats' => [
                'outstanding_liabilities' => Money::str((clone $base)->where('status', Expense::APPROVED)->sum('amount') ?: '0'),
                'pending_approval' => Money::str((clone $base)->where('status', Expense::PENDING)->sum('amount') ?: '0'),
                'total_paid' => Money::str((clone $base)->where('status', Expense::PAID)->sum('amount') ?: '0'),
                'expenses_count' => (clone $base)->count(),
            ],
        ]));
    }

    public function expenses(Supplier $supplier): JsonResponse
    {
        abort_unless(request()->user()->can('expenses.view_all'), 403);

        return $this->ok(ExpenseResource::collection(
            Expense::query()->where('supplier_id', $supplier->id)->with(['category', 'requester'])->latest('expense_date')->paginate($this->perPage())
        ));
    }

    public function update(SupplierRequest $request, Supplier $supplier): JsonResponse
    {
        $original = $supplier->getOriginal();
        $supplier->update($request->validated());
        $this->audit->changes('supplier.updated', $supplier, $original);

        return $this->ok(new SupplierResource($supplier), 'Supplier updated.');
    }

    public function destroy(Supplier $supplier): JsonResponse
    {
        abort_unless(request()->user()->can('suppliers.manage'), 403);

        if ($supplier->expenses()->whereIn('status', [Expense::PENDING, Expense::APPROVED])->exists()) {
            throw FinancialOperationException::field('supplier', 'This supplier has unpaid expenses and cannot be archived.', 409);
        }

        $this->audit->log('supplier.archived', $supplier, $supplier->only('name'));
        $supplier->delete();

        return $this->message('Supplier archived.');
    }
}
