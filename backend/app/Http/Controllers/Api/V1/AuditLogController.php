<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class AuditLogController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        abort_unless($request->user()->can('audit.view'), 403);

        $logs = AuditLog::query()
            ->where('company_id', current_company()->id)
            ->with('user:id,name,email')
            ->when($request->query('event'), fn ($q, $v) => $q->where('event', 'like', $v.'%'))
            ->when($request->query('user_id'), fn ($q, $v) => $q->where('user_id', $v))
            ->when($request->query('date_from'), fn ($q, $v) => $q->whereDate('created_at', '>=', $v))
            ->when($request->query('date_to'), fn ($q, $v) => $q->whereDate('created_at', '<=', $v))
            ->when($request->query('search'), fn ($q, $s) => $q->where(fn ($w) => $w->where('description', 'like', "%{$s}%")->orWhere('event', 'like', "%{$s}%")))
            ->latest('id')
            ->paginate($this->perPage(25));

        return $this->ok($logs->through(fn (AuditLog $l) => self::present($l)));
    }

    public static function present(AuditLog $l): array
    {
        return [
            'id' => $l->id,
            'event' => $l->event,
            'description' => $l->description,
            'user' => $l->user ? ['id' => $l->user->id, 'name' => $l->user->name, 'email' => $l->user->email] : null,
            'company' => $l->relationLoaded('company') && $l->company ? ['id' => $l->company->uuid, 'name' => $l->company->name] : null,
            'subject_type' => $l->auditable_type,
            'subject_id' => $l->auditable_id,
            'old_values' => $l->old_values,
            'new_values' => $l->new_values,
            'ip_address' => $l->ip_address,
            'user_agent' => $l->user_agent,
            'created_at' => $l->created_at?->toIso8601String(),
        ];
    }
}
