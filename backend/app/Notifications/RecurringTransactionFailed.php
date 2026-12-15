<?php

namespace App\Notifications;

class RecurringTransactionFailed extends FlowcashNotification
{
    public function __construct(public int $recurringId, public string $name, public string $scheduledFor, public string $error, ?int $companyId = null)
    {
        $this->companyId = $companyId;
    }

    public static function type(): string
    {
        return 'recurring_failed';
    }

    protected function title(): string
    {
        return "Recurring transaction \"{$this->name}\" failed";
    }

    protected function body(): string
    {
        return "The run scheduled for {$this->scheduledFor} could not be posted: {$this->error}";
    }

    protected function actionUrl(): ?string
    {
        return "/app/recurring/{$this->recurringId}";
    }

    protected function level(): string
    {
        return 'danger';
    }
}
