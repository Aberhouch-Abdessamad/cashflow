<?php

namespace Tests\Unit;

use App\Services\Reconciliation\CsvStatementParser;
use PHPUnit\Framework\TestCase;

class CsvStatementParserTest extends TestCase
{
    public function test_parses_signed_amount_and_formats(): void
    {
        $csv = "Date;Label;Amount\n02/03/2026;Payment;1.234,56\n05/03/2026;Rent;(1.200,00)\n06/03/2026;Fee;12,30-\n";
        $r = (new CsvStatementParser)->parse($csv, ['date' => 0, 'description' => 1, 'amount' => 2, 'date_format' => 'd/m/Y', 'decimal' => ',']);

        $this->assertSame([], $r['errors']);
        $this->assertSame(['1234.56', '-1200.00', '-12.30'], array_map(fn ($x) => $x->amount, $r['rows']));
        $this->assertSame('2026-03-02', $r['rows'][0]->date);
    }

    public function test_debit_credit_columns_and_errors(): void
    {
        $csv = "Date,Desc,Debit,Credit\n2026-03-01,In,,100.00\n2026-03-02,Out,25.10,\nbad,Row,1,\n";
        $r = (new CsvStatementParser)->parse($csv, ['date' => 0, 'description' => 1, 'debit' => 2, 'credit' => 3, 'date_format' => 'Y-m-d']);

        $this->assertSame(['100.00', '-25.10'], array_map(fn ($x) => $x->amount, $r['rows']));
        $this->assertCount(1, $r['errors']);
        $this->assertSame(4, $r['errors'][0]['row']);
    }
}
