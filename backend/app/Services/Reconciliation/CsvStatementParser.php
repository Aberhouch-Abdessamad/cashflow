<?php

namespace App\Services\Reconciliation;

use Carbon\CarbonImmutable;

/**
 * Parses a bank CSV export using a user-supplied column mapping.
 *
 * Mapping keys: date, description, reference (column indexes, 0-based), and either
 * amount (one signed column) or debit + credit (two columns). Options: date_format
 * (PHP format, e.g. d/m/Y), has_header, delimiter, decimal (. or ,), invert (flip signs
 * for banks that export money out as positive).
 */
class CsvStatementParser
{
    public const MAX_ROWS = 5000;

    /** @return array{headers: array<int,string>, rows: array<int,array<int,string>>, delimiter: string} */
    public function read(string $content, ?string $delimiter = null, bool $hasHeader = true, int $limit = self::MAX_ROWS + 1): array
    {
        $content = preg_replace('/^\xEF\xBB\xBF/', '', $content); // strip UTF-8 BOM
        if (! mb_check_encoding($content, 'UTF-8')) {
            $content = mb_convert_encoding($content, 'UTF-8', 'ISO-8859-1');
        }
        $lines = preg_split('/\r\n|\r|\n/', trim($content));
        $delimiter ??= $this->detectDelimiter($lines[0] ?? '');

        $rows = [];
        foreach ($lines as $line) {
            if (trim($line) === '') {
                continue;
            }
            $rows[] = array_map(fn ($v) => trim((string) $v), str_getcsv($line, $delimiter, '"', '\\'));
            if (count($rows) >= $limit + ($hasHeader ? 1 : 0)) {
                break;
            }
        }

        $headers = $hasHeader ? array_shift($rows) ?? [] : array_map(fn ($i) => 'Column '.($i + 1), array_keys($rows[0] ?? []));

        return ['headers' => $headers, 'rows' => $rows, 'delimiter' => $delimiter];
    }

    /**
     * @return array{rows: array<int,StatementRow>, errors: array<int,array{row:int,message:string}>}
     */
    public function parse(string $content, array $mapping): array
    {
        $hasHeader = (bool) ($mapping['has_header'] ?? true);
        $read = $this->read($content, $mapping['delimiter'] ?? null, $hasHeader);
        $out = [];
        $errors = [];

        if (count($read['rows']) > self::MAX_ROWS) {
            $errors[] = ['row' => 0, 'message' => 'The file has more than '.self::MAX_ROWS.' rows. Split it into smaller files.'];

            return ['rows' => [], 'errors' => $errors];
        }

        foreach ($read['rows'] as $i => $cols) {
            $rowNumber = $i + ($hasHeader ? 2 : 1);
            try {
                $date = $this->date($cols[$mapping['date']] ?? '', $mapping['date_format'] ?? null);
                $amount = $this->amount($cols, $mapping);
                if (($mapping['invert'] ?? false) === true) {
                    $amount = str_starts_with($amount, '-') ? substr($amount, 1) : ($amount === '0.00' ? $amount : '-'.$amount);
                }
                if ($amount === '0.00') {
                    throw new \InvalidArgumentException('Amount is zero.');
                }
                $desc = isset($mapping['description']) ? ($cols[$mapping['description']] ?? null) : null;
                $ref = isset($mapping['reference']) ? ($cols[$mapping['reference']] ?? null) : null;
                $out[] = new StatementRow($date, $amount, $desc !== '' ? mb_substr((string) $desc, 0, 255) : null, $ref !== '' && $ref !== null ? mb_substr((string) $ref, 0, 100) : null, $rowNumber);
            } catch (\InvalidArgumentException $e) {
                $errors[] = ['row' => $rowNumber, 'message' => $e->getMessage()];
            }
        }

        return ['rows' => $out, 'errors' => $errors];
    }

    private function detectDelimiter(string $line): string
    {
        $counts = [',' => substr_count($line, ','), ';' => substr_count($line, ';'), "\t" => substr_count($line, "\t"), '|' => substr_count($line, '|')];
        arsort($counts);

        return (string) array_key_first($counts);
    }

    private function date(string $raw, ?string $format): string
    {
        $raw = trim($raw);
        if ($raw === '') {
            throw new \InvalidArgumentException('Date is empty.');
        }
        try {
            $d = $format ? CarbonImmutable::createFromFormat('!'.$format, $raw) : CarbonImmutable::parse($raw);
        } catch (\Throwable) {
            $d = false;
        }
        if (! $d) {
            throw new \InvalidArgumentException("Can’t read the date “{$raw}”".($format ? " with format {$format}." : '. Choose the date format.'));
        }

        return $d->toDateString();
    }

    private function amount(array $cols, array $mapping): string
    {
        $decimal = ($mapping['decimal'] ?? '.') === ',' ? ',' : '.';
        if (isset($mapping['amount']) && $mapping['amount'] !== null && $mapping['amount'] !== '') {
            return $this->number($cols[$mapping['amount']] ?? '', $decimal);
        }
        $debitRaw = $cols[$mapping['debit'] ?? -1] ?? '';
        $creditRaw = $cols[$mapping['credit'] ?? -1] ?? '';
        $debit = trim($debitRaw) === '' ? '0.00' : ltrim($this->number($debitRaw, $decimal), '-');
        $credit = trim($creditRaw) === '' ? '0.00' : ltrim($this->number($creditRaw, $decimal), '-');

        // Credit column = money in, debit column = money out (bank's point of view).
        $net = \App\Support\Money::sub($credit, $debit);

        return \App\Support\Money::str($net);
    }

    /** Accepts 1,234.56 · 1.234,56 · (123.45) · -123.45 · 123.45- · currency symbols. */
    private function number(string $raw, string $decimal): string
    {
        $s = trim($raw);
        if ($s === '') {
            throw new \InvalidArgumentException('Amount is empty.');
        }
        $negative = false;
        if (preg_match('/^\((.*)\)$/', $s, $m)) {
            $negative = true;
            $s = $m[1];
        }
        if (str_ends_with($s, '-')) {
            $negative = true;
            $s = rtrim($s, '-');
        }
        if (str_starts_with($s, '-')) {
            $negative = ! $negative;
            $s = ltrim($s, '-');
        }
        $s = preg_replace('/[^0-9.,]/', '', $s);
        $s = $decimal === ',' ? str_replace(['.', ','], ['', '.'], $s) : str_replace(',', '', $s);
        if (! preg_match('/^\d{1,13}(\.\d{1,2})?$/', $s)) {
            throw new \InvalidArgumentException("Can’t read the amount “{$raw}”.");
        }

        return \App\Support\Money::str(($negative ? '-' : '').$s);
    }
}
