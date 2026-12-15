<?php

namespace App\Services;

use App\Models\AuditLog;
use App\Support\CurrentCompany;
use Illuminate\Database\Eloquent\Model;

/**
 * Append-only audit trail for security- and finance-relevant events.
 */
class AuditLogger
{
    private const REDACT = ['password', 'remember_token', 'token', 'account_number'];

    public function __construct(private CurrentCompany $current) {}

    public function log(
        string $event,
        ?Model $subject = null,
        array $old = [],
        array $new = [],
        ?string $description = null,
        ?int $companyId = null,
        ?int $userId = null,
    ): AuditLog {
        $request = app()->runningInConsole() ? null : request();

        return AuditLog::query()->forceCreate([
            'company_id' => $companyId ?? $this->current->id(),
            'user_id' => $userId ?? auth()->id(),
            'event' => $event,
            'description' => $description,
            'auditable_type' => $subject?->getMorphClass(),
            'auditable_id' => $subject?->getKey(),
            'old_values' => $this->clean($old) ?: null,
            'new_values' => $this->clean($new) ?: null,
            'ip_address' => $request?->ip(),
            'user_agent' => $request ? substr((string) $request->userAgent(), 0, 255) : 'system',
        ]);
    }

    /** Logs the dirty attributes of a model update. Call before save() or pass originals. */
    public function changes(string $event, Model $model, array $original, ?string $description = null): ?AuditLog
    {
        $changes = $model->getChanges();
        unset($changes['updated_at']);
        if (! $changes) {
            return null;
        }

        $old = array_intersect_key($original, $changes);

        return $this->log($event, $model, $old, $changes, $description);
    }

    private function clean(array $values): array
    {
        foreach ($values as $k => $v) {
            if (in_array($k, self::REDACT, true)) {
                $values[$k] = '[redacted]';
            } elseif ($v instanceof \DateTimeInterface) {
                $values[$k] = $v->format('Y-m-d H:i:s');
            }
        }

        return $values;
    }
}
