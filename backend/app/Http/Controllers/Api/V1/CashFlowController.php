<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Services\CashFlowService;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class CashFlowController extends Controller
{
    public function __construct(private CashFlowService $cashFlow) {}

    public function index(Request $request): JsonResponse
    {
        abort_unless($request->user()->can('reports.view'), 403);
        $data = $request->validate([
            'from' => ['nullable', 'date'],
            'to' => ['nullable', 'date', 'after_or_equal:from'],
            'interval' => ['nullable', 'in:day,week,month'],
            'currency' => ['nullable', 'string', 'size:3'],
        ]);

        $to = isset($data['to']) ? CarbonImmutable::parse($data['to']) : CarbonImmutable::today();
        $from = isset($data['from']) ? CarbonImmutable::parse($data['from']) : $to->subMonthsNoOverflow(11)->startOfMonth();
        abort_if($from->diffInDays($to) > 1100, 422, 'Please select a period of at most 3 years.');
        $interval = $data['interval'] ?? ($from->diffInDays($to) <= 31 ? 'day' : 'month');

        return $this->ok($this->cashFlow->actual($from, $to, $interval, $data['currency'] ?? null));
    }

    public function forecast(Request $request): JsonResponse
    {
        abort_unless($request->user()->can('reports.view'), 403);
        $data = $request->validate([
            'months' => ['nullable', 'integer', 'between:1,12'],
            'currency' => ['nullable', 'string', 'size:3'],
        ]);

        return $this->ok($this->cashFlow->forecast((int) ($data['months'] ?? 3), $data['currency'] ?? null));
    }
}
