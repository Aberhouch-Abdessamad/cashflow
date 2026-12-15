<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\Finance\ReverseRequest;
use App\Http\Requests\Finance\TransferRequest;
use App\Http\Resources\TransferResource;
use App\Models\Transfer;
use App\Services\TransferService;
use App\Support\Money;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class TransferController extends Controller
{
    public function __construct(private TransferService $transfers) {}

    public function index(Request $request): JsonResponse
    {
        abort_unless($request->user()->can('transactions.view'), 403);

        $items = Transfer::query()
            ->with(['fromAccount', 'toAccount', 'creator'])
            ->when($request->query('account_id'), fn ($q, $id) => $q->where(fn ($w) => $w->where('from_account_id', $id)->orWhere('to_account_id', $id)))
            ->when($request->query('date_from'), fn ($q, $v) => $q->whereDate('date', '>=', $v))
            ->when($request->query('date_to'), fn ($q, $v) => $q->whereDate('date', '<=', $v))
            ->latest('date')->latest('id')
            ->paginate($this->perPage());

        return $this->ok(TransferResource::collection($items));
    }

    public function store(TransferRequest $request): JsonResponse
    {
        $transfer = $this->transfers->transfer(
            (int) $request->input('from_account_id'),
            (int) $request->input('to_account_id'),
            Money::str($request->input('amount')),
            $request->input('date'),
            $request->input('description'),
        );

        return $this->created(new TransferResource($transfer), 'Transfer completed.');
    }

    public function reverse(ReverseRequest $request, Transfer $transfer): JsonResponse
    {
        $this->transfers->reverse($transfer, $request->input('reason'));

        return $this->ok(new TransferResource($transfer->refresh()->load(['fromAccount', 'toAccount'])), 'Transfer reversed.');
    }
}
