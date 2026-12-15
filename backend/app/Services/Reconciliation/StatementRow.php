<?php

namespace App\Services\Reconciliation;

/** One normalised statement row, whatever its source (CSV file or a bank feed). */
final class StatementRow
{
    public function __construct(
        public readonly string $date,        // Y-m-d
        public readonly string $amount,      // signed, 2 dp; positive = money in
        public readonly ?string $description,
        public readonly ?string $reference,
        public readonly ?int $rowNumber = null,
    ) {}
}
