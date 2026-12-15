<?php

namespace App\Support;

use App\Models\Company;
use RuntimeException;

/**
 * Request-scoped holder for the tenant resolved by the `tenant` middleware.
 */
final class CurrentCompany
{
    private ?Company $company = null;

    public function set(?Company $company): void
    {
        $this->company = $company;
    }

    public function get(): ?Company
    {
        return $this->company;
    }

    public function id(): ?int
    {
        return $this->company?->id;
    }

    public function check(): bool
    {
        return $this->company !== null;
    }

    public function require(): Company
    {
        return $this->company ?? throw new RuntimeException('No current company resolved for this request.');
    }
}
