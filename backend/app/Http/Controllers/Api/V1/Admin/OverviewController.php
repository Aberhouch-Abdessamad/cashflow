<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Http\Controllers\Api\V1\AuditLogController;
use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\Company;
use App\Models\Plan;
use App\Models\PlatformPayment;
use App\Models\Subscription;
use App\Models\SupportTicket;
use App\Models\Transaction;
use App\Models\User;
use App\Support\Money;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class OverviewController extends Controller
{
    public function index(): JsonResponse
    {
        $today = CarbonImmutable::today();

        return $this->ok([
            'stats' => [
                'companies' => Company::query()->count(),
                'active_companies' => Company::query()->where('status', 'active')->count(),
                'suspended_companies' => Company::query()->where('status', 'suspended')->count(),
                'users' => User::query()->count(),
                'new_companies_30d' => Company::query()->where('created_at', '>=', now()->subDays(30))->count(),
                'trialing' => $this->latestSubscriptions()->where('status', 'trialing')->count(),
                'paying' => $this->latestSubscriptions()->where('status', 'active')->where('amount', '>', 0)->count(),
                'mrr' => $this->mrr(),
                'revenue_30d' => Money::str(PlatformPayment::query()->where('status', 'paid')->where('paid_at', '>=', $today->subDays(30))->sum('amount') ?: '0'),
                'open_tickets' => SupportTicket::query()->whereIn('status', ['open', 'in_progress', 'waiting'])->count(),
                'transactions_30d' => Transaction::query()->withoutGlobalScope('company')->where('created_at', '>=', now()->subDays(30))->count(),
            ],
            'signups' => $this->monthlyCount(Company::query(), 'created_at', 6),
            'recent_companies' => Company::query()->with(['owner:id,name,email', 'subscription.plan:id,name'])->latest()->limit(6)->get()->map(fn ($c) => [
                'id' => $c->uuid, 'name' => $c->name, 'status' => $c->status, 'owner' => $c->owner?->name,
                'plan' => $c->subscription?->plan?->name, 'subscription_status' => $c->subscription?->status,
                'created_at' => $c->created_at->toIso8601String(),
            ]),
            'recent_activity' => AuditLog::query()->with(['user:id,name,email', 'company:id,uuid,name'])->latest('id')->limit(10)->get()
                ->map(fn ($l) => AuditLogController::present($l)),
        ]);
    }

    public function revenue(Request $request): JsonResponse
    {
        $months = (int) ($request->validate(['months' => ['nullable', 'integer', 'between:3,36']])['months'] ?? 12);
        $from = CarbonImmutable::today()->subMonthsNoOverflow($months - 1)->startOfMonth();

        $payments = PlatformPayment::query()->where('status', 'paid')->where('paid_at', '>=', $from)
            ->selectRaw("DATE_FORMAT(paid_at, '%Y-%m') as ym, SUM(amount) as total, COUNT(*) as count")
            ->groupBy('ym')->get()->keyBy('ym');

        $series = [];
        $cursor = $from;
        $total = Money::zero();
        while ($cursor->lte(CarbonImmutable::today())) {
            $key = $cursor->format('Y-m');
            $amount = (string) ($payments[$key]->total ?? '0');
            $total = $total->plus(Money::of($amount));
            $series[] = ['period' => $key, 'label' => $cursor->format('M Y'), 'revenue' => Money::str($amount), 'payments' => (int) ($payments[$key]->count ?? 0)];
            $cursor = $cursor->addMonthNoOverflow();
        }

        $byPlan = Plan::query()->get()->map(function ($plan) {
            $subs = $this->latestSubscriptions()->where('plan_id', $plan->id)->whereIn('status', ['active', 'trialing', 'past_due'])->get();

            return [
                'plan' => $plan->name,
                'companies' => $subs->count(),
                'paying' => $subs->where('status', 'active')->count(),
                'mrr' => Money::str(Money::add(...($subs->where('status', 'active')->map(fn ($s) => $this->monthlyAmount($s))->all() ?: ['0']))),
            ];
        });

        return $this->ok([
            'mrr' => $this->mrr(),
            'arr' => Money::str(Money::mul($this->mrr(), '12')),
            'total_revenue' => Money::str($total),
            'series' => $series,
            'by_plan' => $byPlan,
            'status_breakdown' => $this->latestSubscriptions()->selectRaw('status, COUNT(*) as c')->groupBy('status')->pluck('c', 'status'),
            'churned_90d' => Subscription::query()->whereIn('status', ['cancelled', 'expired'])->where('updated_at', '>=', now()->subDays(90))->count(),
            'recent_payments' => PlatformPayment::query()->with(['company:id,uuid,name', 'plan:id,name'])->latest('paid_at')->limit(10)->get()->map(fn ($p) => [
                'id' => $p->id, 'company' => $p->company?->name, 'plan' => $p->plan?->name, 'amount' => (string) $p->amount,
                'currency' => $p->currency, 'paid_at' => $p->paid_at->toDateString(), 'method' => $p->method, 'reference' => $p->reference,
            ]),
        ]);
    }

    public function activity(Request $request): JsonResponse
    {
        $logs = AuditLog::query()->with(['user:id,name,email', 'company:id,uuid,name'])
            ->when($request->query('event'), fn ($q, $v) => $q->where('event', 'like', $v.'%'))
            ->when($request->query('company_id'), fn ($q, $v) => $q->whereHas('company', fn ($c) => $c->where('uuid', $v)))
            ->when($request->query('user_id'), fn ($q, $v) => $q->where('user_id', $v))
            ->when($request->query('date_from'), fn ($q, $v) => $q->whereDate('created_at', '>=', $v))
            ->when($request->query('date_to'), fn ($q, $v) => $q->whereDate('created_at', '<=', $v))
            ->when($request->query('search'), fn ($q, $s) => $q->where(fn ($w) => $w->where('event', 'like', "%{$s}%")->orWhere('description', 'like', "%{$s}%")->orWhere('ip_address', 'like', "%{$s}%")))
            ->latest('id')->paginate($this->perPage(25));

        return $this->ok($logs->through(fn ($l) => AuditLogController::present($l)));
    }

    private function latestSubscriptions()
    {
        return Subscription::query()->whereIn('id', Subscription::query()->selectRaw('MAX(id)')->groupBy('company_id'));
    }

    private function monthlyAmount(Subscription $s): string
    {
        return $s->billing_cycle === 'yearly' ? Money::str(Money::div($s->amount, '12')) : (string) $s->amount;
    }

    private function mrr(): string
    {
        $subs = $this->latestSubscriptions()->where('status', 'active')->get();

        return Money::str(Money::add(...($subs->map(fn ($s) => $this->monthlyAmount($s))->all() ?: ['0'])));
    }

    private function monthlyCount($query, string $column, int $months): array
    {
        $from = CarbonImmutable::today()->subMonthsNoOverflow($months - 1)->startOfMonth();
        $rows = $query->where($column, '>=', $from)->selectRaw("DATE_FORMAT({$column}, '%Y-%m') as ym, COUNT(*) as c")->groupBy('ym')->pluck('c', 'ym');
        $out = [];
        for ($c = $from; $c->lte(CarbonImmutable::today()); $c = $c->addMonthNoOverflow()) {
            $out[] = ['label' => $c->format('M'), 'count' => (int) ($rows[$c->format('Y-m')] ?? 0)];
        }

        return $out;
    }
}
