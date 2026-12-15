<?php

namespace Tests\Unit;

use App\Services\InvoiceCalculator;
use PHPUnit\Framework\TestCase;

class InvoiceCalculatorTest extends TestCase
{
    private InvoiceCalculator $calc;

    protected function setUp(): void
    {
        $this->calc = new InvoiceCalculator;
    }

    public function test_simple_invoice_with_tax(): void
    {
        $r = $this->calc->calculate([
            ['description' => 'Design', 'quantity' => '2', 'unit_price' => '150.00', 'tax_rate' => '20'],
            ['description' => 'Hosting', 'quantity' => '1', 'unit_price' => '49.99', 'tax_rate' => '0'],
        ]);

        $this->assertSame('349.99', $r['subtotal']);
        $this->assertSame('0.00', $r['discount_total']);
        $this->assertSame('60.00', $r['tax_total']);
        $this->assertSame('409.99', $r['total']);
        $this->assertSame('300.00', $r['items'][0]['line_total']);
    }

    public function test_line_discount_applies_before_tax(): void
    {
        $r = $this->calc->calculate([
            ['description' => 'Item', 'quantity' => '3', 'unit_price' => '33.33', 'discount_rate' => '10', 'tax_rate' => '20'],
        ]);

        // 3 × 33.33 = 99.99; discount 10% = 10.00; net 89.99; tax 20% = 18.00
        $this->assertSame('99.99', $r['subtotal']);
        $this->assertSame('10.00', $r['discount_total']);
        $this->assertSame('18.00', $r['tax_total']);
        $this->assertSame('107.99', $r['total']);
    }

    public function test_invoice_discount_is_allocated_and_totals_reconcile(): void
    {
        $r = $this->calc->calculate([
            ['description' => 'A', 'quantity' => '1', 'unit_price' => '100.00', 'tax_rate' => '20'],
            ['description' => 'B', 'quantity' => '1', 'unit_price' => '200.00', 'tax_rate' => '10'],
        ], 'fixed', '30.00');

        // Discount allocated 10 / 20 → taxable 90 and 180 → tax 18 + 18 = 36
        $this->assertSame('300.00', $r['subtotal']);
        $this->assertSame('30.00', $r['discount_total']);
        $this->assertSame('36.00', $r['tax_total']);
        $this->assertSame('306.00', $r['total']);
    }

    public function test_fixed_discount_cannot_exceed_net(): void
    {
        $r = $this->calc->calculate([
            ['description' => 'A', 'quantity' => '1', 'unit_price' => '50.00', 'tax_rate' => '0'],
        ], 'fixed', '80.00');

        $this->assertSame('50.00', $r['discount_total']);
        $this->assertSame('0.00', $r['total']);
    }

    public function test_percent_invoice_discount(): void
    {
        $r = $this->calc->calculate([
            ['description' => 'A', 'quantity' => '1.5', 'unit_price' => '80.00', 'tax_rate' => '0'],
        ], 'percent', '12.5');

        $this->assertSame('120.00', $r['subtotal']);
        $this->assertSame('15.00', $r['discount_total']);
        $this->assertSame('105.00', $r['total']);
    }
}
