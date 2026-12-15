<?php

namespace App\Notifications;

use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;

/** Sent by e-mail to an invitee who may not have an account yet (on-demand notifiable). */
class MemberInvited extends Notification implements ShouldQueue
{
    use Queueable;

    public function __construct(public string $companyName, public string $inviterName, public string $role, public string $token) {}

    public function via(object $notifiable): array
    {
        return ['mail'];
    }

    public function toMail(object $notifiable): MailMessage
    {
        return (new MailMessage)
            ->subject("You're invited to join {$this->companyName} on FLOWCASH")
            ->greeting('Hello,')
            ->line("{$this->inviterName} invited you to join {$this->companyName} as {$this->role}.")
            ->action('Accept invitation', frontend_url('/accept-invitation?token='.$this->token))
            ->line('This invitation expires in 7 days.');
    }
}
