<?php

namespace App\Support;

use Brick\Math\BigDecimal;
use Brick\Math\RoundingMode;

/**
 * Exact decimal arithmetic for monetary values.
 *
 * All money in FLOWCASH is handled as decimal strings (DECIMAL(15,2) in MySQL)
 * and computed with brick/math. Floats are never used for money.
 */
final class Money
{
    public const SCALE = 2;

    public static function of(BigDecimal|string|int|null $value): BigDecimal
    {
        if ($value instanceof BigDecimal) {
            return $value;
        }

        if ($value === null || $value === '') {
            return BigDecimal::zero();
        }

        return BigDecimal::of((string) $value);
    }

    public static function zero(): BigDecimal
    {
        return BigDecimal::zero();
    }

    /** Round to 2 dp (half-up, i.e. commercial rounding). */
    public static function round(BigDecimal|string|int|null $value, int $scale = self::SCALE): BigDecimal
    {
        return self::of($value)->toScale($scale, RoundingMode::HalfUp);
    }

    /** Normalised string representation for persistence / JSON, e.g. "1250.00". */
    public static function str(BigDecimal|string|int|null $value): string
    {
        return (string) self::round($value);
    }

    public static function add(BigDecimal|string|int|null ...$values): BigDecimal
    {
        $sum = BigDecimal::zero();
        foreach ($values as $v) {
            $sum = $sum->plus(self::of($v));
        }

        return $sum;
    }

    public static function sub(BigDecimal|string|int|null $a, BigDecimal|string|int|null $b): BigDecimal
    {
        return self::of($a)->minus(self::of($b));
    }

    public static function mul(BigDecimal|string|int|null $a, BigDecimal|string|int|null $b): BigDecimal
    {
        return self::of($a)->multipliedBy(self::of($b));
    }

    /** Percentage of an amount, rounded to cents: $amount * $rate / 100. */
    public static function percent(BigDecimal|string|int|null $amount, BigDecimal|string|int|null $rate): BigDecimal
    {
        return self::round(self::of($amount)->multipliedBy(self::of($rate))->dividedBy(100, 6, RoundingMode::HalfUp));
    }

    /** Ratio as percent (e.g. utilization), 2 dp. Returns 0 when the denominator is 0. */
    public static function ratio(BigDecimal|string|int|null $part, BigDecimal|string|int|null $whole): BigDecimal
    {
        $whole = self::of($whole);
        if ($whole->isZero()) {
            return BigDecimal::zero()->toScale(2);
        }

        return self::of($part)->multipliedBy(100)->dividedBy($whole, 2, RoundingMode::HalfUp);
    }

    public static function div(BigDecimal|string|int|null $a, BigDecimal|string|int|null $b, int $scale = self::SCALE): BigDecimal
    {
        $b = self::of($b);
        if ($b->isZero()) {
            return BigDecimal::zero()->toScale($scale);
        }

        return self::of($a)->dividedBy($b, $scale, RoundingMode::HalfUp);
    }

    public static function cmp(BigDecimal|string|int|null $a, BigDecimal|string|int|null $b): int
    {
        return self::of($a)->compareTo(self::of($b));
    }

    public static function isPositive(BigDecimal|string|int|null $value): bool
    {
        return self::of($value)->isPositive();
    }

    public static function max(BigDecimal|string|int|null $a, BigDecimal|string|int|null $b): BigDecimal
    {
        return self::cmp($a, $b) >= 0 ? self::of($a) : self::of($b);
    }
}


