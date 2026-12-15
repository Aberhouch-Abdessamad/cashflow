<?php

namespace Tests\Unit;

use App\Models\RecurringTransaction;
use App\Services\RecurringService;
use Carbon\CarbonImmutable;
use Tests\TestCase;

class RecurringScheduleTest extends TestCase
{
    private function rec(string $frequency, string $start, ?string $end = null): RecurringTransaction
    {
        $r = new RecurringTransaction;
        $r->forceFill(['frequency' => $frequency, 'start_date' => $start, 'end_date' => $end, 'status' => 'active']);

        return $r;
    }

    public function test_monthly_schedule_does_not_drift_at_month_end(): void
    {
        $svc = app(RecurringService::class);
        $r = $this->rec('monthly', '2026-01-31');

        $this->assertSame('2026-02-28', $svc->nextOnOrAfter($r, CarbonImmutable::parse('2026-01-31'), true)->toDateString());
        $this->assertSame('2026-03-31', $svc->nextOnOrAfter($r, CarbonImmutable::parse('2026-02-28'), true)->toDateString());
    }

    public function test_quarterly_weekly_and_yearly(): void
    {
        $svc = app(RecurringService::class);

        $this->assertSame('2026-04-15', $svc->nextOnOrAfter($this->rec('quarterly', '2026-01-15'), CarbonImmutable::parse('2026-01-16'))->toDateString());
        $this->assertSame('2026-01-08', $svc->nextOnOrAfter($this->rec('weekly', '2026-01-01'), CarbonImmutable::parse('2026-01-01'), true)->toDateString());
        $this->assertSame('2028-02-29', $svc->nextOnOrAfter($this->rec('yearly', '2024-02-29'), CarbonImmutable::parse('2028-01-01'))->toDateString());
    }

    public function test_respects_end_date(): void
    {
        $svc = app(RecurringService::class);
        $this->assertNull($svc->nextOnOrAfter($this->rec('monthly', '2026-01-10', '2026-02-20'), CarbonImmutable::parse('2026-02-11')));
    }
}
