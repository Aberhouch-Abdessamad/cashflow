<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Http\Controllers\Controller;
use App\Models\PlatformSetting;
use App\Services\AuditLogger;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class SettingsController extends Controller
{
    public function __construct(private AuditLogger $audit) {}

    public function show(): JsonResponse
    {
        return $this->ok(array_merge(PlatformSetting::all_settings(), [
            'environment' => [
                'app_env' => app()->environment(),
                'mail_mailer' => config('mail.default'),
                'mail_configured' => ! in_array(config('mail.default'), ['log', 'array'], true),
                'queue_connection' => config('queue.default'),
                'uploads_disk' => config('flowcash.uploads.disk'),
                'storage_configured' => config('flowcash.uploads.disk') !== 's3' || (bool) config('filesystems.disks.s3.bucket'),
            ],
        ]));
    }

    public function update(Request $request): JsonResponse
    {
        $data = $request->validate([
            'platform_name' => ['sometimes', 'string', 'max:60'],
            'support_email' => ['sometimes', 'email'],
            'allow_registrations' => ['sometimes', 'boolean'],
            'maintenance_banner' => ['nullable', 'string', 'max:255'],
            'trial_days' => ['sometimes', 'integer', 'between:0,90'],
            'default_plan' => ['sometimes', 'string', 'exists:plans,slug'],
            'default_currency' => ['sometimes', 'string', 'size:3'],
        ]);

        $old = array_intersect_key(PlatformSetting::all_settings(), $data);
        PlatformSetting::put($data);
        $this->audit->log('admin.settings_updated', null, $old, $data);

        return $this->show();
    }
}
