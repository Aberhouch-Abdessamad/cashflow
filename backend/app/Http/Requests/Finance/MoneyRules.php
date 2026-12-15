<?php

namespace App\Http\Requests\Finance;

final class MoneyRules
{
    /** Positive amount with at most 2 decimals, fits DECIMAL(15,2). */
    public static function positive(bool $required = true): array
    {
        return [$required ? 'required' : 'sometimes', 'numeric', 'decimal:0,2', 'gt:0', 'max:9999999999999.99'];
    }

    /** Any amount (may be zero / negative), e.g. balances. */
    public static function any(bool $required = true): array
    {
        return [$required ? 'required' : 'sometimes', 'numeric', 'decimal:0,2', 'between:-9999999999999.99,9999999999999.99'];
    }
}
