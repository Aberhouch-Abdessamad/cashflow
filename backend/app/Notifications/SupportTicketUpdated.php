<?php

namespace App\Notifications;

class SupportTicketUpdated extends FlowcashNotification
{
    public function __construct(public int $ticketId, public string $reference, public string $subject, public string $update, public bool $forStaff = false, ?int $companyId = null)
    {
        $this->companyId = $companyId;
    }

    public static function type(): string
    {
        return 'support_updated';
    }

    protected function title(): string
    {
        return "Support request {$this->reference} updated";
    }

    protected function body(): string
    {
        return "\"{$this->subject}\": {$this->update}";
    }

    protected function actionUrl(): ?string
    {
        return $this->forStaff ? "/admin/support/{$this->ticketId}" : "/app/support/{$this->ticketId}";
    }
}
