<?php

namespace App\Notifications;

class ExpenseRejected extends FlowcashNotification
{
    public function __construct(public int $expenseId, public string $reference, public string $title, public string $reason, ?int $companyId = null)
    {
        $this->companyId = $companyId;
    }

    public static function type(): string
    {
        return 'expense_rejected';
    }

    protected function title(): string
    {
        return "Expense {$this->reference} rejected";
    }

    protected function body(): string
    {
        return "Your expense \"{$this->title}\" was rejected. Reason: {$this->reason}";
    }

    protected function actionUrl(): ?string
    {
        return "/app/expenses/{$this->expenseId}";
    }

    protected function level(): string
    {
        return 'danger';
    }
}
