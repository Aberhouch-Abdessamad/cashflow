<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Http\Controllers\Controller;
use App\Http\Resources\SubscriptionResource;
use App\Models\Company;
use App\Models\Plan;
use App\Models\PlatformPayment;
use App\Models\Subscription;
use App\Services\AuditLogger;
use App\Support\Money;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

/**
 * Manual subscription management. No payment gateway is wired in: payments received
 * offline (bank transfer, etc.) are recorded here and extend the subscription period.
 */
class SubscriptionController extends Controller
{
    public function __construct(private AuditLogger $audit) {}

    public function index(Request $request): JsonResponse
    {
        $latestIds = Subscription::query()->selectRaw('MAX(id)')->groupBy('company_id');

        $subs = Subscription::query()->whereIn('id', $latestIds)
            ->with(['company:id,uuid,name,status', 'plan'])
            ->when($request->query('status'), fn ($q, $v) => $q->where('status', $v))
            ->when($request->query('plan_id'), fn ($q, $v) => $q->where('plan_id', $v))
            ->when($request->query('search'), fn ($q, $s) => $q->whereHas('company', fn ($c) => $c->where('name', 'like', "%{$s}%")))
            ->when($request->query('expiring'), fn ($q) => $q->where(fn ($w) => $w
                ->whereBetween('ends_at', [now(), now()->addDays(14)])
                ->orWhereBetween('trial_ends_at', [now(), now()->addDays(14)])))
            ->latest('updated_at')->paginate($this->perPage(20));

        return $this->ok(SubscriptionResource::collection($subs));
    }

    /** Changes plan / status / cycle / period for a company's current subscription. */
    public function update(Request $request, string $companyUuid): JsonResponse
    {
        $company = Company::query()->where('uuid', $companyUuid)->firstOrFail();
        $data = $request->validate([
            'plan_id' => ['required', 'exists:plans,id'],
            'status' => ['required', Rule::in(Subscription::STATUSES)],
            'billing_cycle' => ['required', Rule::in(['monthly', 'yearly'])],
            'amount' => ['nullable', 'numeric', 'decimal:0,2', 'gte:0'],
            'ends_at' => ['nullable', 'date'],
            'trial_ends_at' => ['nullable', 'date'],
            'notes' => ['nullable', 'string', 'max:255'],
        ]);

        $plan = Plan::query()->findOrFail($data['plan_id']);
        $current = $company->subscription;

        $sub = DB::transaction(function () use ($company, $plan, $data, $current) {
            $amount = $data['amount'] ?? ($data['billing_cycle'] === 'yearly' ? $plan->price_yearly : $plan->price_monthly);

            // A plan change starts a new subscription record so history is preserved.
            if (! $current || $current->plan_id !== $plan->id || $current->billing_cycle !== $data['billing_cycle']) {
                if ($current && ! in_array($current->status, ['cancelled', 'expired'], true)) {
                    $current->forceFill(['status' => 'cancelled', 'cancelled_at' => now(), 'notes' => 'Replaced by plan change'])->save();
                }
                $sub = new Subscription;
                $sub->forceFill(['company_id' => $company->id, 'starts_at' => now()]);
            } else {
                $sub = $current;
            }

            $sub->forceFill([
                'plan_id' => $plan->id,
                'status' => $data['status'],
                'billing_cycle' => $data['billing_cycle'],
                'amount' => Money::str($amount),
                'currency' => $plan->currency,
                'ends_at' => $data['ends_at'] ?? $sub->ends_at,
                'trial_ends_at' => $data['trial_ends_at'] ?? $sub->trial_ends_at,
                'cancelled_at' => $data['status'] === 'cancelled' ? ($sub->cancelled_at ?? now()) : null,
                'notes' => $data['notes'] ?? $sub->notes,
            ])->save();

            return $sub;
        });

        $this->audit->log('admin.subscription_updated', $sub, $current ? ['plan_id' => $current->plan_id, 'status' => $current->status] : [], [
            'plan' => $plan->name, 'status' => $sub->status, 'cycle' => $sub->billing_cycle,
        ], null, $company->id);

        return $this->ok(new SubscriptionResource($sub->load(['plan', 'company'])), 'Subscription updated.');
    }

    public function payments(Request $request): JsonResponse
    {
        $payments = PlatformPayment::query()->with(['company:id,uuid,name', 'plan:id,name'])
            ->when($request->query('company_id'), fn ($q, $v) => $q->whereHas('company', fn ($c) => $c->where('uuid', $v)))
            ->when($request->query('date_from'), fn ($q, $v) => $q->whereDate('paid_at', '>=', $v))
            ->when($request->query('date_to'), fn ($q, $v) => $q->whereDate('paid_at', '<=', $v))
            ->latest('paid_at')->latest('id')->paginate($this->perPage(20));

        return $this->ok($payments->through(fn ($p) => [
            'id' => $p->id,
            'company' => $p->company ? ['id' => $p->company->uuid, 'name' => $p->company->name] : null,
            'plan' => $p->plan?->name,
            'amount' => (string) $p->amount,
            'currency' => $p->currency,
            'method' => $p->method,
            'reference' => $p->reference,
            'status' => $p->status,
            'paid_at' => $p->paid_at->toDateString(),
            'period_start' => $p->period_start?->toDateString(),
            'period_end' => $p->period_end?->toDateString(),
        ]));
    }

    /** Records an offline payment and extends the subscription by one billing cycle. */
    public function recordPayment(Request $request, string $companyUuid): JsonResponse
    {
        $company = Company::query()->where('uuid', $companyUuid)->firstOrFail();
        $data = $request->validate([
            'amount' => ['required', 'numeric', 'decimal:0,2', 'gt:0'],
            'paid_at' => ['required', 'date', 'before_or_equal:today'],
            'method' => ['required', Rule::in(['bank_transfer', 'card', 'cash', 'cheque', 'other'])],
            'reference' => ['nullable', 'string', 'max:100'],
        ]);

        $payment = DB::transaction(function () use ($company, $data, $request) {
            $sub = Subscription::query()->where('company_id', $company->id)->latest('id')->lockForUpdate()->firstOrFail();

            $base = $sub->ends_at && $sub->ends_at->isFuture() ? CarbonImmutable::parse($sub->ends_at) : CarbonImmutable::parse($data['paid_at']);
            $end = $sub->billing_cycle === 'yearly' ? $base->addYearNoOverflow() : $base->addMonthNoOverflow();

            $payment = PlatformPayment::query()->forceCreate([
                'company_id' => $company->id,
                'subscription_id' => $sub->id,
                'plan_id' => $sub->plan_id,
                'amount' => Money::str($data['amount']),
                'currency' => $sub->currency,
                'method' => $data['method'],
                'reference' => $data['reference'] ?? null,
                'status' => 'paid',
                'paid_at' => $data['paid_at'],
                'period_start' => $base->toDateString(),
                'period_end' => $end->toDateString(),
                'recorded_by' => $request->user()->id,
            ]);

            $sub->forceFill(['status' => 'active', 'ends_at' => $end, 'cancelled_at' => null])->save();

            return $payment;
        });

        $this->audit->log('admin.platform_payment_recorded', $company, [], ['amount' => (string) $payment->amount, 'until' => $payment->period_end?->toDateString()], null, $company->id);

        return $this->created(['id' => $payment->id, 'period_end' => $payment->period_end?->toDateString()], 'Payment recorded. Subscription active until '.$payment->period_end?->format('M j, Y').'.');
    }
}
