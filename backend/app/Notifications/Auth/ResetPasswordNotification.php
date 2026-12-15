<?php

namespace App\Notifications\Auth;

use Illuminate\Auth\Notifications\ResetPassword;
use Illuminate\Notifications\Messages\MailMessage;

class ResetPasswordNotification extends ResetPassword
{
    public function toMail($notifiable): MailMessage
    {
        $url = frontend_url('/reset-password?token='.$this->token.'&email='.urlencode($notifiable->getEmailForPasswordReset()));

        return (new MailMessage)
            ->subject('Reset your FLOWCASH password')
            ->line('We received a request to reset the password for your account.')
            ->action('Reset password', $url)
            ->line('This link expires in '.config('auth.passwords.users.expire', 60).' minutes.')
            ->line('If you did not request a password reset, you can ignore this email.');
    }
}
