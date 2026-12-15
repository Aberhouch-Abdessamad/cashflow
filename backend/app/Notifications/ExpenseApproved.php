<?php

namespace App\Notifications;

class ExpenseApproved extends FlowcashNotification
{
    public function __construct(public int $expenseId, public string $reference, public string $title, public string $approver, ?int $companyId = null)
    {
        $this->companyId = $companyId;
    }

    public static function type(): string
    {
        return 'expense_approved';
    }

    protected function title(): string
    {
        return "Expense {$this->reference} approved";
    }

    protected function body(): string
    {
        return "Your expense \"{$this->title}\" was approved by {$this->approver} and is queued for payment.";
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
