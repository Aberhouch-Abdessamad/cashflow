<?php

namespace App\Notifications;

class ExpenseProcessed extends FlowcashNotification
{
    public function __construct(public int $expenseId, public string $reference, public string $title, public string $amount, public string $currency, ?int $companyId = null)
    {
        $this->companyId = $companyId;
    }

    public static function type(): string
    {
        return 'expense_processed';
    }

    protected function title(): string
    {
        return "Expense {$this->reference} paid";
    }

    protected function body(): string
    {
        return "Finance has paid your expense \"{$this->title}\" ({$this->currency} {$this->amount}).";
    }

    protected function actionUrl(): ?string
    {
        return "/app/expenses/{$this->expenseId}";
    }

    protected function level(): string
    {
        return 'success';
    }
}
