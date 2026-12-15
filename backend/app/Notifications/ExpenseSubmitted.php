<?php

namespace App\Notifications;

class ExpenseSubmitted extends FlowcashNotification
{
    public function __construct(public int $expenseId, public string $reference, public string $title, public string $amount, public string $currency, public string $requester, ?int $companyId = null)
    {
        $this->companyId = $companyId;
    }

    public static function type(): string
    {
        return 'expense_submitted';
    }

    protected function title(): string
    {
        return "Expense {$this->reference} awaits approval";
    }

    protected function body(): string
    {
        return "{$this->requester} submitted \"{$this->title}\" for {$this->currency} {$this->amount}.";
    }

    protected function actionUrl(): ?string
    {
        return "/app/expenses/{$this->expenseId}";
    }

    protected function actionText(): string
    {
        return 'Review expense';
    }
}
