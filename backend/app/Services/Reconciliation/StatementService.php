<?php

namespace App\Services\Reconciliation;

use App\Exceptions\FinancialOperationException;
use App\Models\BankStatement;
use App\Models\BankStatementLine;
use App\Models\FinancialAccount;
use App\Models\Reconciliation;
use App\Models\StatementImport;
use App\Models\Transaction;
use App\Services\AuditLogger;
use App\Support\Money;
use Carbon\CarbonImmutable;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * Statement-based reconciliation.
 *
 * A statement covers one account and one period, with the bank's opening and closing
 * balances. Statement lines (imported from CSV or a bank feed) are matched one-to-one
 * with posted ledger transactions. The statement can be completed only when every line
 * is matched or ignored and the cleared balance equals the bank's closing balance.
 * Completing never changes ledger history; the difference must be explained first.
 */
class StatementService
{
    /** Matching window around the statement line date, in days. */
    public const WINDOW = 5;

    public function __construct(private CsvStatementParser $csv, private AuditLogger $audit) {}

    public function create(FinancialAccount $account, array $data, int $userId): BankStatement
    {
        if (CarbonImmutable::parse($data['period_end'])->lessThan(CarbonImmutable::parse($data['period_start']))) {
            throw FinancialOperationException::field('period_end', 'The end date must be on or after the start date.');
        }
        $overlap = BankStatement::query()->where('financial_account_id', $account->id)
            ->whereDate('period_start', '<=', $data['period_end'])->whereDate('period_end', '>=', $data['period_start'])->first();
        if ($overlap) {
            throw FinancialOperationException::field('period_start', 'This period overlaps the statement for '.$overlap->period_start->toDateString().' – '.$overlap->period_end->toDateString().'.');
        }

        $s = new BankStatement;
        $s->forceFill([
            'financial_account_id' => $account->id,
            'period_start' => $data['period_start'],
            'period_end' => $data['period_end'],
            'opening_balance' => Money::str($data['opening_balance']),
            'closing_balance' => Money::str($data['closing_balance']),
            'status' => 'in_progress',
            'notes' => $data['notes'] ?? null,
            'created_by' => $userId,
        ])->save();
        $this->audit->log('statement.created', $s, [], $s->only(['period_start', 'period_end', 'opening_balance', 'closing_balance']));

        return $s;
    }

    /** Parses a file without saving anything: headers, sample rows and per-row problems. */
    public function preview(string $content, array $mapping): array
    {
        $read = $this->csv->read($content, $mapping['delimiter'] ?? null, (bool) ($mapping['has_header'] ?? true), 20);
        $result = isset($mapping['date']) ? $this->csv->parse($content, $mapping) : ['rows' => [], 'errors' => []];

        return [
            'headers' => $read['headers'],
            'sample' => array_slice($read['rows'], 0, 10),
            'delimiter' => $read['delimiter'],
            'parsed' => array_map(fn (StatementRow $r) => ['row' => $r->rowNumber, 'date' => $r->date, 'amount' => $r->amount, 'description' => $r->description, 'reference' => $r->reference], array_slice($result['rows'], 0, 10)),
            'valid_rows' => count($result['rows']),
            'errors' => array_slice($result['errors'], 0, 50),
            'error_count' => count($result['errors']),
        ];
    }

    public function importCsv(BankStatement $statement, string $filename, string $content, array $mapping, int $userId): StatementImport
    {
        $this->assertOpen($statement);
        $parsed = $this->csv->parse($content, $mapping);

        return $this->importRows($statement, $parsed['rows'], $parsed['errors'], $filename, hash('sha256', $content), $mapping, $userId, 'csv');
    }

    /**
     * @param  array<int,StatementRow>  $rows
     */
    public function importRows(BankStatement $statement, array $rows, array $errors, string $filename, string $checksum, array $mapping, int $userId, string $source): StatementImport
    {
        return DB::transaction(function () use ($statement, $rows, $errors, $filename, $checksum, $mapping, $userId, $source) {
            $locked = BankStatement::query()->whereKey($statement->id)->lockForUpdate()->firstOrFail();
            $this->assertOpen($locked);

            $import = new StatementImport;
            $import->forceFill([
                'bank_statement_id' => $locked->id,
                'filename' => mb_substr($filename, 0, 255),
                'checksum' => $checksum,
                'mapping' => $mapping,
                'rows_total' => count($rows) + count($errors),
                'created_by' => $userId,
            ])->save();

            $existing = BankStatementLine::query()->where('financial_account_id', $locked->financial_account_id)
                ->pluck('fingerprint')->countBy();
            $seen = [];
            $imported = 0;
            $duplicates = 0;

            foreach ($rows as $row) {
                if ($row->date < $locked->period_start->toDateString() || $row->date > $locked->period_end->toDateString()) {
                    $errors[] = ['row' => $row->rowNumber, 'message' => "Date {$row->date} is outside the statement period."];

                    continue;
                }
                $fp = $this->fingerprint($locked->financial_account_id, $row);
                // Same-looking rows inside one file are allowed (two identical coffees),
                // but the nth copy is a duplicate only if n copies already exist.
                $seen[$fp] = ($seen[$fp] ?? 0) + 1;
                if (($existing[$fp] ?? 0) >= $seen[$fp]) {
                    $duplicates++;

                    continue;
                }

                $line = new BankStatementLine;
                $line->forceFill([
                    'bank_statement_id' => $locked->id,
                    'financial_account_id' => $locked->financial_account_id,
                    'statement_import_id' => $import->id,
                    'date' => $row->date,
                    'description' => $row->description,
                    'reference' => $row->reference,
                    'amount' => $row->amount,
                    'fingerprint' => $fp,
                    'status' => 'unmatched',
                    'row_number' => $row->rowNumber,
                ])->save();
                $imported++;
            }

            $import->forceFill([
                'rows_imported' => $imported,
                'rows_duplicate' => $duplicates,
                'rows_failed' => count($errors),
                'errors' => array_slice($errors, 0, 200),
            ])->save();
            if ($locked->source === 'manual') {
                $locked->forceFill(['source' => $source])->save();
            }

            $this->audit->log('statement.imported', $locked, [], ['file' => $filename, 'imported' => $imported, 'duplicates' => $duplicates, 'failed' => count($errors)]);

            return $import;
        });
    }

    /** Candidate transactions for each unmatched line: same account, same signed amount, within the window. */
    public function suggestions(BankStatement $statement): array
    {
        $lines = BankStatementLine::query()->where('bank_statement_id', $statement->id)->where('status', 'unmatched')->get();
        if ($lines->isEmpty()) {
            return [];
        }
        $pool = $this->unmatchedTransactions($statement, $lines->min('date'), $lines->max('date'));

        $out = [];
        foreach ($lines as $line) {
            $out[$line->id] = $this->rank($line, $pool)->take(3)->map(fn ($c) => [
                'transaction_id' => $c['tx']->id,
                'reference' => $c['tx']->reference,
                'date' => $c['tx']->date->toDateString(),
                'description' => $c['tx']->description,
                'amount' => (string) $c['tx']->amount,
                'direction' => $c['tx']->direction,
                'days_apart' => $c['days'],
                'score' => $c['score'],
            ])->values()->all();
        }

        return $out;
    }

    /** Matches lines that have exactly one candidate within 3 days. Returns the number matched. */
    public function autoMatch(BankStatement $statement, int $userId): int
    {
        $this->assertOpen($statement);

        return DB::transaction(function () use ($statement, $userId) {
            $lines = BankStatementLine::query()->where('bank_statement_id', $statement->id)->where('status', 'unmatched')->lockForUpdate()->get();
            if ($lines->isEmpty()) {
                return 0;
            }
            $pool = $this->unmatchedTransactions($statement, $lines->min('date'), $lines->max('date'));
            $used = [];
            $matched = 0;
            foreach ($lines as $line) {
                $candidates = $this->rank($line, $pool)->filter(fn ($c) => $c['days'] <= 3 && ! isset($used[$c['tx']->id]))->values();
                if ($candidates->count() !== 1) {
                    continue; // ambiguous or nothing: leave for a person
                }
                $tx = $candidates[0]['tx'];
                $used[$tx->id] = true;
                $line->forceFill(['status' => 'matched', 'transaction_id' => $tx->id, 'matched_at' => now(), 'matched_by' => $userId, 'match_method' => 'auto'])->save();
                $matched++;
            }
            if ($matched) {
                $this->audit->log('statement.auto_matched', $statement, [], ['matched' => $matched]);
            }

            return $matched;
        });
    }

    public function match(BankStatementLine $line, int $transactionId, int $userId): BankStatementLine
    {
        return DB::transaction(function () use ($line, $transactionId, $userId) {
            $locked = BankStatementLine::query()->whereKey($line->id)->lockForUpdate()->firstOrFail();
            $statement = BankStatement::query()->findOrFail($locked->bank_statement_id);
            $this->assertOpen($statement);
            if ($locked->status === 'matched') {
                throw FinancialOperationException::field('line', 'This line is already matched. Unmatch it first.', 409);
            }

            $tx = Transaction::query()->whereKey($transactionId)->lockForUpdate()->first();
            if (! $tx || $tx->financial_account_id !== $locked->financial_account_id) {
                throw FinancialOperationException::field('transaction_id', 'Choose a transaction from the same account.');
            }
            if ($tx->status !== 'posted') {
                throw FinancialOperationException::field('transaction_id', 'Reversed transactions can’t be matched.');
            }
            $signed = $tx->direction === Transaction::IN ? Money::of($tx->amount) : Money::of($tx->amount)->negated();
            if (! $signed->isEqualTo(Money::of($locked->amount))) {
                throw FinancialOperationException::field('transaction_id', 'The amounts differ ('.Money::str($signed).' vs '.Money::str($locked->amount).'). Record the difference as its own transaction, then match each one.');
            }
            if (BankStatementLine::query()->where('transaction_id', $tx->id)->exists()) {
                throw FinancialOperationException::field('transaction_id', "{$tx->reference} is already matched to another statement line.", 409);
            }

            $locked->forceFill(['status' => 'matched', 'transaction_id' => $tx->id, 'matched_at' => now(), 'matched_by' => $userId, 'match_method' => 'manual'])->save();
            $this->audit->log('statement.line_matched', $statement, [], ['line' => $locked->id, 'transaction' => $tx->reference]);

            return $locked;
        });
    }

    public function unmatch(BankStatementLine $line): BankStatementLine
    {
        return DB::transaction(function () use ($line) {
            $locked = BankStatementLine::query()->whereKey($line->id)->lockForUpdate()->firstOrFail();
            $statement = BankStatement::query()->findOrFail($locked->bank_statement_id);
            $this->assertOpen($statement);
            $was = $locked->transaction_id;
            $locked->forceFill(['status' => 'unmatched', 'transaction_id' => null, 'matched_at' => null, 'matched_by' => null, 'match_method' => null])->save();
            $this->audit->log('statement.line_unmatched', $statement, ['transaction_id' => $was], ['line' => $locked->id]);

            return $locked;
        });
    }

    public function setIgnored(BankStatementLine $line, bool $ignored): BankStatementLine
    {
        $statement = BankStatement::query()->findOrFail($line->bank_statement_id);
        $this->assertOpen($statement);
        if ($line->status === 'matched') {
            throw FinancialOperationException::field('line', 'Unmatch the line before ignoring it.', 409);
        }
        $line->forceFill(['status' => $ignored ? 'ignored' : 'unmatched'])->save();
        $this->audit->log($ignored ? 'statement.line_ignored' : 'statement.line_restored', $statement, [], ['line' => $line->id]);

        return $line;
    }

    /** Totals used by the workspace and by completion. */
    public function summary(BankStatement $statement): array
    {
        $lines = BankStatementLine::query()->where('bank_statement_id', $statement->id)->get(['amount', 'status']);
        $sumAll = Money::add(...$lines->pluck('amount')->map(fn ($a) => (string) $a)->all());
        $sumMatched = Money::add(...$lines->where('status', 'matched')->pluck('amount')->map(fn ($a) => (string) $a)->all());

        $opening = Money::of($statement->opening_balance);
        $closing = Money::of($statement->closing_balance);
        $cleared = $opening->plus($sumMatched);

        return [
            'lines' => $lines->count(),
            'matched' => $lines->where('status', 'matched')->count(),
            'unmatched' => $lines->where('status', 'unmatched')->count(),
            'ignored' => $lines->where('status', 'ignored')->count(),
            'cleared_balance' => Money::str($cleared),
            'difference' => Money::str($closing->minus($cleared)),
            // Opening + every imported line should equal the bank's closing balance; if not, rows are missing.
            'statement_total' => Money::str($opening->plus($sumAll)),
            'statement_complete' => $opening->plus($sumAll)->isEqualTo($closing),
            'can_complete' => $lines->where('status', 'unmatched')->count() === 0 && $closing->isEqualTo($cleared) && ! $statement->isCompleted(),
        ];
    }

    public function complete(BankStatement $statement, int $userId): BankStatement
    {
        return DB::transaction(function () use ($statement, $userId) {
            $locked = BankStatement::query()->whereKey($statement->id)->lockForUpdate()->firstOrFail();
            $this->assertOpen($locked);
            $sum = $this->summary($locked);
            if ($sum['unmatched'] > 0) {
                throw FinancialOperationException::field('statement', "{$sum['unmatched']} lines are still unmatched. Match or ignore them first.");
            }
            if (! Money::of($sum['difference'])->isZero()) {
                throw FinancialOperationException::field('statement', "The cleared balance is {$sum['cleared_balance']} but the statement closes at {$locked->closing_balance}. Difference: {$sum['difference']}.");
            }

            $account = FinancialAccount::query()->whereKey($locked->financial_account_id)->lockForUpdate()->firstOrFail();
            $rec = new Reconciliation;
            $rec->forceFill([
                'financial_account_id' => $account->id,
                'statement_date' => $locked->period_end->toDateString(),
                'statement_balance' => (string) $locked->closing_balance,
                'system_balance' => $sum['cleared_balance'],
                'difference' => '0.00',
                'status' => 'balanced',
                'notes' => "Statement {$locked->period_start->toDateString()} – {$locked->period_end->toDateString()}: {$sum['matched']} lines matched, {$sum['ignored']} ignored.",
                'reconciled_by' => $userId,
            ])->save();

            $locked->forceFill(['status' => 'completed', 'completed_at' => now(), 'completed_by' => $userId, 'reconciliation_id' => $rec->id])->save();

            if (! $account->last_reconciled_at || $account->last_reconciled_at->lessThanOrEqualTo($locked->period_end)) {
                $account->forceFill(['last_reconciled_at' => $locked->period_end->toDateString(), 'last_reconciled_balance' => (string) $locked->closing_balance])->save();
            }
            $this->audit->log('statement.completed', $locked, ['status' => 'in_progress'], ['status' => 'completed', 'closing_balance' => (string) $locked->closing_balance]);

            return $locked;
        });
    }

    public function reopen(BankStatement $statement, int $userId, string $reason): BankStatement
    {
        return DB::transaction(function () use ($statement, $userId, $reason) {
            $locked = BankStatement::query()->whereKey($statement->id)->lockForUpdate()->firstOrFail();
            if (! $locked->isCompleted()) {
                throw FinancialOperationException::field('statement', 'This statement is not completed.', 409);
            }
            $later = BankStatement::query()->where('financial_account_id', $locked->financial_account_id)->where('status', 'completed')
                ->whereDate('period_start', '>', $locked->period_end->toDateString())->exists();
            if ($later) {
                throw FinancialOperationException::field('statement', 'A later statement for this account is completed. Reopen the latest one first.');
            }

            $locked->forceFill(['status' => 'in_progress', 'reopened_at' => now(), 'reopened_by' => $userId, 'reopen_reason' => mb_substr($reason, 0, 250)])->save();

            // The account's "last reconciled" marker falls back to the previous completed statement.
            $previous = BankStatement::query()->where('financial_account_id', $locked->financial_account_id)->where('status', 'completed')
                ->orderByDesc('period_end')->first();
            FinancialAccount::query()->whereKey($locked->financial_account_id)->update([
                'last_reconciled_at' => $previous?->period_end?->toDateString(),
                'last_reconciled_balance' => $previous ? (string) $previous->closing_balance : null,
            ]);
            $this->audit->log('statement.reopened', $locked, ['status' => 'completed'], ['status' => 'in_progress', 'reason' => $reason]);

            return $locked;
        });
    }

    /** Posted, not-yet-matched transactions of the account, for manual matching. */
    public function candidates(BankStatement $statement, ?string $search = null, ?string $amount = null): Collection
    {
        return Transaction::query()->where('financial_account_id', $statement->financial_account_id)->where('status', 'posted')
            ->whereNotIn('id', BankStatementLine::query()->whereNotNull('transaction_id')->select('transaction_id'))
            ->whereBetween('date', [$statement->period_start->subDays(30)->toDateString(), $statement->period_end->addDays(30)->toDateString()])
            ->when($amount, fn ($q) => $q->where('amount', Money::str(Money::of($amount)->abs())))
            ->when($search, function ($q, $s) {
                $like = '%'.str_replace(['%', '_'], ['\%', '\_'], $s).'%';
                $q->where(fn ($w) => $w->where('reference', 'like', $like)->orWhere('description', 'like', $like));
            })
            ->orderBy('date')->limit(100)->get();
    }

    private function unmatchedTransactions(BankStatement $statement, $from, $to): Collection
    {
        $from = CarbonImmutable::parse($from)->subDays(self::WINDOW)->toDateString();
        $to = CarbonImmutable::parse($to)->addDays(self::WINDOW)->toDateString();

        return Transaction::query()->where('financial_account_id', $statement->financial_account_id)->where('status', 'posted')
            ->whereNotIn('id', BankStatementLine::query()->whereNotNull('transaction_id')->select('transaction_id'))
            ->whereBetween('date', [$from, $to])->get();
    }

    /** @return Collection<int, array{tx: Transaction, days: int, score: int}> best first */
    private function rank(BankStatementLine $line, Collection $pool): Collection
    {
        $amount = Money::of($line->amount);
        $lineDate = CarbonImmutable::parse($line->date);
        $words = $this->words(($line->description ?? '').' '.($line->reference ?? ''));

        return $pool->filter(function (Transaction $tx) use ($amount) {
            $signed = $tx->direction === Transaction::IN ? Money::of($tx->amount) : Money::of($tx->amount)->negated();

            return $signed->isEqualTo($amount);
        })->map(function (Transaction $tx) use ($lineDate, $words) {
            $days = (int) abs($lineDate->diffInDays(CarbonImmutable::parse($tx->date)));
            $overlap = count(array_intersect($words, $this->words(($tx->description ?? '').' '.$tx->reference)));
            $score = max(0, 100 - $days * 12) + min(30, $overlap * 10);

            return ['tx' => $tx, 'days' => $days, 'score' => $score];
        })->filter(fn ($c) => $c['days'] <= self::WINDOW)->sortByDesc('score')->values();
    }

    private function words(string $s): array
    {
        $parts = preg_split('/[^a-z0-9]+/', mb_strtolower($s)) ?: [];

        return array_values(array_unique(array_filter($parts, fn ($w) => strlen($w) >= 3)));
    }

    private function fingerprint(int $accountId, StatementRow $row): string
    {
        $text = preg_replace('/\s+/', ' ', mb_strtolower(trim(($row->description ?? '').'|'.($row->reference ?? ''))));

        return hash('sha256', $accountId.'|'.$row->date.'|'.$row->amount.'|'.$text);
    }

    private function assertOpen(BankStatement $statement): void
    {
        if ($statement->isCompleted()) {
            throw FinancialOperationException::field('statement', 'This statement is completed. Reopen it to make changes.', 409);
        }
    }
}
