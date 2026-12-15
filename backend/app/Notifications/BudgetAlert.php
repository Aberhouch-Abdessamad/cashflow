<?php

namespace App\Notifications;

class BudgetAlert extends FlowcashNotification
{
    public function __construct(public int $budgetId, public string $budgetName, public string $level, public string $percent, public string $spent, public string $limit, public string $currency, ?int $companyId = null)
    {
        $this->companyId = $companyId;
    }

    public static function type(): string
    {
        return 'budget_alert';
    }

    protected function title(): string
    {
        return $this->level === 'exceeded'
            ? "Budget \"{$this->budgetName}\" exceeded"
            : "Budget \"{$this->budgetName}\" at {$this->percent}%";
    }

    protected function body(): string
    {
        return "Spending is {$this->currency} {$this->spent} of a {$this->currency} {$this->limit} budget ({$this->percent}% utilized).";
    }

    protected function actionUrl(): ?string
    {
        return "/app/budgets/{$this->budgetId}";
    }

    protected function level(): string
    {
        return $this->level === 'exceeded' ? 'danger' : 'warning';
    }
}
