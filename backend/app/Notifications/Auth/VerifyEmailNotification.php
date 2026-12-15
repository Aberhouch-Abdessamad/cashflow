<?php

namespace App\Notifications\Auth;

use Illuminate\Auth\Notifications\VerifyEmail;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\URL;

/**
 * Sends a link to the SPA (/verify-email), which forwards the signed API URL
 * to the backend for verification.
 */
class VerifyEmailNotification extends VerifyEmail
{
    protected function verificationUrl($notifiable): string
    {
        $apiUrl = URL::temporarySignedRoute(
            'verification.verify',
            Carbon::now()->addMinutes(60),
            ['id' => $notifiable->getKey(), 'hash' => sha1($notifiable->getEmailForVerification())],
        );

        return frontend_url('/verify-email?url='.urlencode($apiUrl));
    }

    public function toMail($notifiable): MailMessage
    {
        return (new MailMessage)
            ->subject('Verify your FLOWCASH email address')
            ->greeting('Welcome to FLOWCASH!')
            ->line('Please confirm your email address to secure your account.')
            ->action('Verify email address', $this->verificationUrl($notifiable))
            ->line('This link expires in 60 minutes. If you did not create an account, no action is required.');
    }
}
