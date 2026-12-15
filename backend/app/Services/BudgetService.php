<?php

namespace App\Services;

use App\Exceptions\FinancialOperationException;
use App\Models\Budget;
use App\Models\BudgetAlert;
use App\Models\Company;
use App\Models\Transaction;
use App\Notifications\BudgetAlert as BudgetAlertNotification;
use App\Support\Money;
use Illuminate\Support\Facades\Log;

/**
 * Budget utilization is computed from ACTUAL posted expense entries only (never forecasts).
 */
class BudgetService
{
    public function __construct(private NotificationTargets $targets) {}

    public function spent(Budget $budget): string
    {
        $sum = Transaction::query()
            ->forCompany($budget->company_id)
            ->reportable()
            ->where('type', Transaction::TYPE_EXPENSE)
            ->whereBetween('date', [$budget->start_date->toDateString(), $budget->end_date->toDateString()])
            ->when($budget->category_id, fn ($q) => $q->where('category_id', $budget->category_id))
            ->when($budget->department_id, fn ($q) => $q->where('department_id', $budget->department_id))
            ->sum('amount');

        return Money::str((string) ($sum ?: '0'));
    }

    public function summary(Budget $budget): array
    {
        $spent = $this->spent($budget);
        $percent = Money::ratio($spent, $budget->amount);
        $remaining = Money::sub($budget->amount, $spent);

        $status = match (true) {
            Money::cmp($percent, '100') >= 0 => 'exceeded',
            Money::cmp($percent, (string) $budget->alert_threshold) >= 0 => 'warning',
            default => 'on_track',
        };

        // Linear projection to period end, kept separate from actuals.
        $totalDays = max(1, (int) $budget->start_date->diffInDays($budget->end_date) + 1);
        $elapsed = min($totalDays, max(1, (int) $budget->start_date->diffInDays(today()) + 1));
        $projected = today()->lt($budget->start_date) ? '0.00' : Money::str(Money::div(Money::mul($spent, (string) $totalDays), (string) $elapsed));

        return [
            'spent' => $spent,
            'remaining' => Money::str($remaining),
            'utilization_percent' => (string) $percent,
            'status' => $status,
            'forecast_spend' => $projected,
            'days_elapsed' => (int) $elapsed,
            'days_total' => (int) $totalDays,
        ];
    }

    /** Creates threshold / exceeded alerts once per budget (idempotent via unique key) and notifies. */
    public function checkAlertsFor(int $companyId, ?string $date = null): void
    {
        $date ??= today()->toDateString();

        $budgets = Budget::query()->forCompany($companyId)
            ->where('is_active', true)
            ->whereDate('start_date', '<=', $date)
            ->whereDate('end_date', '>=', $date)
            ->get();

        foreach ($budgets as $budget) {
            $this->evaluate($budget);
        }
    }

    public function evaluate(Budget $budget): void
    {
        $summary = $this->summary($budget);
        $percent = $summary['utilization_percent'];

        $levels = [];
        if (Money::cmp($percent, (string) $budget->alert_threshold) >= 0) {
            $levels[] = 'threshold';
        }
        if (Money::cmp($percent, '100') >= 0) {
            $levels[] = 'exceeded';
        }

        foreach ($levels as $level) {
            $inserted = BudgetAlert::query()->insertOrIgnore([
                'budget_id' => $budget->id,
                'level' => $level,
                'utilization_percent' => $percent,
                'spent' => $summary['spent'],
                'created_at' => now(),
                'updated_at' => now(),
            ]);

            if ($inserted) {
                $this->notify($budget, $level, $summary);
            }
        }
    }

    /** Blocks spending that would breach a budget marked as a hard limit. */
    public function assertWithinHardLimits(int $companyId, ?int $categoryId, ?int $departmentId, string $date, string $amount): void
    {
        $budgets = Budget::query()->forCompany($companyId)
            ->where('is_active', true)
            ->where('hard_limit', true)
            ->whereDate('start_date', '<=', $date)
            ->whereDate('end_date', '>=', $date)
            ->where(fn ($q) => $q->whereNull('category_id')->orWhere('category_id', $categoryId))
            ->where(fn ($q) => $q->whereNull('department_id')->orWhere('department_id', $departmentId))
            ->get();

        foreach ($budgets as $budget) {
            $after = Money::add($this->spent($budget), $amount);
            if (Money::cmp($after, $budget->amount) > 0) {
                $available = Money::str(Money::max(Money::sub($budget->amount, $this->spent($budget)), '0'));
                throw FinancialOperationException::field(
                    'amount',
                    "This payment would exceed the \"{$budget->name}\" spending limit. Remaining: {$available}.",
                );
            }
        }
    }

    private function notify(Budget $budget, string $level, array $summary): void
    {
        try {
            $company = Company::query()->find($budget->company_id);
            $this->targets->send(
                $this->targets->withPermission($budget->company_id, 'budgets.view'),
                new BudgetAlertNotification(
                    $budget->id, $budget->name, $level, $summary['utilization_percent'], $summary['spent'],
                    (string) $budget->amount, $company?->currency ?? '', $budget->company_id,
                ),
            );
        } catch (\Throwable $e) {
            Log::warning('Budget alert notification failed', ['budget' => $budget->id, 'error' => $e->getMessage()]);
        }
    }
}
