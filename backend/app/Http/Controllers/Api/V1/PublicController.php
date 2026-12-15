<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Resources\PlanResource;
use App\Models\ContactMessage;
use App\Models\Plan;
use App\Models\PlatformSetting;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class PublicController extends Controller
{
    public function plans(): JsonResponse
    {
        return $this->ok(PlanResource::collection(
            Plan::query()->where('is_active', true)->where('is_public', true)->orderBy('sort_order')->orderBy('price_monthly')->get()
        ));
    }

    public function platform(): JsonResponse
    {
        return $this->ok([
            'name' => PlatformSetting::get('platform_name'),
            'support_email' => PlatformSetting::get('support_email'),
            'allow_registrations' => (bool) PlatformSetting::get('allow_registrations', true),
            'trial_days' => (int) PlatformSetting::get('trial_days', 14),
            'currencies' => config('flowcash.currencies'),
            'maintenance_banner' => PlatformSetting::get('maintenance_banner'),
        ]);
    }

    public function contact(Request $request): JsonResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'email' => ['required', 'email', 'max:190'],
            'company' => ['nullable', 'string', 'max:150'],
            'subject' => ['nullable', 'string', 'max:190'],
            'message' => ['required', 'string', 'min:10', 'max:5000'],
            'website' => ['prohibited'], // honeypot
        ]);

        $msg = new ContactMessage;
        $msg->fill($data);
        $msg->forceFill(['ip_address' => $request->ip()])->save();

        return $this->message("Thanks {$data['name']} — we'll get back to you within one business day.", 201);
    }
}
