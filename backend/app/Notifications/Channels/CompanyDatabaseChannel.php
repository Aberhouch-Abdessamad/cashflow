<?php

namespace App\Notifications\Channels;

use Illuminate\Notifications\Channels\DatabaseChannel;
use Illuminate\Notifications\Notification;

/**
 * Database channel that also stores the company the notification belongs to,
 * so the in-app notification center can be filtered per tenant.
 */
class CompanyDatabaseChannel extends DatabaseChannel
{
    protected function buildPayload($notifiable, Notification $notification)
    {
        $payload = parent::buildPayload($notifiable, $notification);
        $payload['company_id'] = property_exists($notification, 'companyId') ? $notification->companyId : null;

        return $payload;
    }
}
