<?php

namespace Tests\Unit;

use App\Support\Money;
use PHPUnit\Framework\TestCase;

class MoneyTest extends TestCase
{
    public function test_addition_is_exact(): void
    {
        // 0.1 + 0.2 is the classic float failure; decimals must be exact.
        $this->assertSame('0.30', Money::str(Money::add('0.10', '0.20')));
        $this->assertSame('1000000000.03', Money::str(Money::add('999999999.99', '0.04')));
    }

    public function test_rounding_is_half_up(): void
    {
        $this->assertSame('2.68', Money::str('2.675'));
        $this->assertSame('-2.68', Money::str('-2.675'));
        $this->assertSame('0.01', Money::str('0.005'));
    }

    public function test_percent_and_ratio(): void
    {
        $this->assertSame('20.00', Money::str(Money::percent('100.00', '20')));
        $this->assertSame('3.33', Money::str(Money::percent('16.65', '20')));
        $this->assertSame('75.00', (string) Money::ratio('750', '1000'));
        $this->assertSame('0.00', (string) Money::ratio('5', '0'));
    }

    public function test_comparison(): void
    {
        $this->assertSame(1, Money::cmp('10.01', '10.00'));
        $this->assertSame(0, Money::cmp('10', '10.00'));
        $this->assertTrue(Money::isPositive('0.01'));
        $this->assertFalse(Money::isPositive('0.00'));
    }
}
