<?php

namespace App\Services;

use App\Support\Money;
use Brick\Math\BigDecimal;
use Brick\Math\RoundingMode;

/**
 * Server-side invoice math. Totals supplied by clients are ignored.
 *
 * Per line:   subtotal = qty × unit_price
 *             line_discount = subtotal × discount_rate%
 *             net = subtotal − line_discount             (shown as line_total)
 * Invoice:    invoice discount (percent of net, or fixed ≤ net) is allocated pro-rata to lines,
 *             tax = (net − allocated discount) × tax_rate% per line
 *             total = Σsubtotal − (Σline_discount + invoice discount) + Σtax
 */
class InvoiceCalculator
{
    /**
     * @param  array<int, array{description:string, quantity:string|int, unit_price:string|int, discount_rate?:string|int|null, tax_rate?:string|int|null}>  $items
     * @return array{items: array<int, array>, subtotal: string, discount_total: string, tax_total: string, total: string}
     */
    public function calculate(array $items, ?string $discountType = null, string|int|null $discountValue = '0'): array
    {
        $lines = [];
        $netSum = BigDecimal::zero();
        $subtotal = BigDecimal::zero();
        $lineDiscountSum = BigDecimal::zero();

        foreach (array_values($items) as $i => $item) {
            $qty = BigDecimal::of((string) $item['quantity'])->toScale(3, RoundingMode::HalfUp);
            $price = Money::round($item['unit_price']);
            $discRate = BigDecimal::of((string) ($item['discount_rate'] ?? '0'));
            $taxRate = BigDecimal::of((string) ($item['tax_rate'] ?? '0'));

            $lineSubtotal = Money::round($qty->multipliedBy($price));
            $lineDiscount = Money::percent($lineSubtotal, $discRate);
            $net = $lineSubtotal->minus($lineDiscount);

            $lines[] = [
                'description' => trim((string) $item['description']),
                'quantity' => (string) $qty,
                'unit_price' => (string) $price,
                'discount_rate' => (string) $discRate->toScale(2, RoundingMode::HalfUp),
                'tax_rate' => (string) $taxRate->toScale(2, RoundingMode::HalfUp),
                'line_subtotal' => (string) $lineSubtotal,
                'line_discount' => (string) $lineDiscount,
                'net' => $net,
                'tax_rate_bd' => $taxRate,
                'position' => $i,
            ];

            $subtotal = $subtotal->plus($lineSubtotal);
            $lineDiscountSum = $lineDiscountSum->plus($lineDiscount);
            $netSum = $netSum->plus($net);
        }

        // Invoice-level discount
        $invoiceDiscount = BigDecimal::zero();
        if ($discountType === 'percent') {
            $invoiceDiscount = Money::percent($netSum, $discountValue ?? '0');
        } elseif ($discountType === 'fixed') {
            $invoiceDiscount = Money::round($discountValue ?? '0');
        }
        if ($invoiceDiscount->isGreaterThan($netSum)) {
            $invoiceDiscount = $netSum;
        }

        // Allocate the invoice discount pro-rata (largest-remainder on the last non-zero line).
        $allocated = BigDecimal::zero();
        $lastIdx = null;
        foreach ($lines as $idx => $l) {
            if ($l['net']->isPositive()) {
                $lastIdx = $idx;
            }
        }

        $taxTotal = BigDecimal::zero();
        foreach ($lines as $idx => &$l) {
            if ($idx === $lastIdx) {
                $share = $invoiceDiscount->minus($allocated);
            } else {
                $share = $netSum->isZero()
                    ? BigDecimal::zero()
                    : Money::round($invoiceDiscount->multipliedBy($l['net'])->dividedBy($netSum, 6, RoundingMode::HalfUp));
            }
            $allocated = $allocated->plus($share);

            $taxable = $l['net']->minus($share);
            $tax = Money::percent($taxable, $l['tax_rate_bd']);
            $taxTotal = $taxTotal->plus($tax);

            $l['line_tax'] = (string) $tax;
            $l['line_total'] = (string) $l['net'];
            unset($l['net'], $l['tax_rate_bd']);
        }
        unset($l);

        $discountTotal = $lineDiscountSum->plus($invoiceDiscount);
        $total = $subtotal->minus($discountTotal)->plus($taxTotal);

        return [
            'items' => $lines,
            'subtotal' => Money::str($subtotal),
            'discount_total' => Money::str($discountTotal),
            'tax_total' => Money::str($taxTotal),
            'total' => Money::str($total),
        ];
    }
}


