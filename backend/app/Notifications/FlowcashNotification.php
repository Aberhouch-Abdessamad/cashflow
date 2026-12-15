<?php

namespace App\Notifications;

use App\Models\NotificationPreference;
use App\Notifications\Channels\CompanyDatabaseChannel;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;

/**
 * Base class for business notifications. Channels respect each user's
 * notification preferences (in-app / email) per notification type.
 */
abstract class FlowcashNotification extends Notification implements ShouldQueue
{
    use Queueable;

    public ?int $companyId = null;

    /** Preference key, e.g. "expense_approved". */
    abstract public static function type(): string;

    abstract protected function title(): string;

    abstract protected function body(): string;

    protected function actionUrl(): ?string
    {
        return null;
    }

    protected function actionText(): string
    {
        return 'Open FLOWCASH';
    }

    protected function level(): string
    {
        return 'info'; // info | success | warning | danger
    }

    public function via(object $notifiable): array
    {
        $pref = method_exists($notifiable, 'notificationPreferences')
            ? $notifiable->notificationPreferences->firstWhere('type', static::type())
            : null;

        $channels = [];
        if (! $pref || $pref->in_app) {
            $channels[] = CompanyDatabaseChannel::class;
        }
        if ((! $pref || $pref->email) && ! empty($notifiable->email)) {
            $channels[] = 'mail';
        }

        return $channels;
    }

    public function toArray(object $notifiable): array
    {
        return [
            'type' => static::type(),
            'title' => $this->title(),
            'body' => $this->body(),
            'level' => $this->level(),
            'url' => $this->actionUrl(),
        ];
    }

    public function toMail(object $notifiable): MailMessage
    {
        $mail = (new MailMessage)
            ->subject($this->title().' — FLOWCASH')
            ->greeting('Hello '.($notifiable->name ?? '').',')
            ->line($this->body());

        if ($url = $this->actionUrl()) {
            $mail->action($this->actionText(), frontend_url($url));
        }

        return $mail->salutation('— The FLOWCASH team');
    }

    public static function types(): array
    {
        return [
            InvoicePaymentReceived::type() => 'Invoice payment received',
            InvoiceOverdue::type() => 'Invoice became overdue',
            ExpenseSubmitted::type() => 'Expense submitted for approval',
            ExpenseApproved::type() => 'Expense approved',
            ExpenseRejected::type() => 'Expense rejected',
            ExpenseProcessed::type() => 'Expense paid',
            BudgetAlert::type() => 'Budget threshold reached',
            RecurringTransactionFailed::type() => 'Recurring transaction failed',
            SupportTicketUpdated::type() => 'Support request updates',
        ];
    }

    /** Ensure preferences are available for via() without N+1 when notifying many users. */
    public static function preloadPreferences(iterable $users): void
    {
        foreach ($users as $user) {
            if (! $user->relationLoaded('notificationPreferences')) {
                $user->setRelation('notificationPreferences', NotificationPreference::query()->where('user_id', $user->id)->get());
            }
        }
    }
}
