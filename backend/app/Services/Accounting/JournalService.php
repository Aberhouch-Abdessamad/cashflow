<?php

namespace App\Services\Accounting;

use App\Exceptions\FinancialOperationException;
use App\Models\Company;
use App\Models\JournalEntry;
use App\Models\JournalLine;
use App\Models\LedgerAccount;
use App\Services\AuditLogger;
use App\Support\Money;
use Brick\Math\BigDecimal;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Creates, posts, reverses and voids journal entries.
 *
 * Invariants enforced here (and re-checked inside the posting transaction):
 *  - every line has exactly one positive side (debit or credit), 2 dp;
 *  - total debits equal total credits and are greater than zero;
 *  - every account belongs to the company and is active;
 *  - the entry date is not in a closed period;
 *  - posted entries are immutable; corrections are reversing entries.
 */
class JournalService
{
    public function __construct(
        private PeriodService $periods,
        private AuditLogger $audit,
    ) {}

    /**
     * @param  array{date:string, memo?:?string, reference?:?string, lines:array<int,array{ledger_account_id:int,debit?:?string,credit?:?string,description?:?string,department_id?:?int}>}  $data
     */
    public function createDraft(Company $company, array $data, ?int $userId, string $origin = 'manual', ?Model $source = null): JournalEntry
    {
        return DB::transaction(function () use ($company, $data, $userId, $origin, $source) {
            $lines = $this->normalise($company->id, $data['lines'] ?? []);

            $entry = new JournalEntry;
            $entry->forceFill([
                'company_id' => $company->id,
                // Temporary unique value; replaced by JE-<id> below. Numbering from the row id
                // avoids locking the company row while an account row is already locked.
                'number' => 'TMP-'.Str::random(24),
                'date' => $data['date'],
                'currency' => $data['currency'] ?? $company->currency,
                'status' => JournalEntry::DRAFT,
                'origin' => $origin,
                'memo' => isset($data['memo']) ? Str::limit((string) $data['memo'], 250) : null,
                'reference' => $data['reference'] ?? null,
                'source_type' => $source?->getMorphClass(),
                'source_id' => $source?->getKey(),
                'reversal_of_id' => $data['reversal_of_id'] ?? null,
                'created_by' => $userId,
            ])->save();

            $this->writeLines($entry, $lines);
            $entry->forceFill([
                'number' => 'JE-'.str_pad((string) $entry->id, 6, '0', STR_PAD_LEFT),
                'total' => Money::str($this->sum($lines, 'debit')),
            ])->save();

            if ($origin === 'manual') {
                $this->audit->log('journal.drafted', $entry, [], ['number' => $entry->number, 'total' => (string) $entry->total]);
            }

            return $entry->load('lines');
        });
    }

    public function updateDraft(JournalEntry $entry, array $data): JournalEntry
    {
        return DB::transaction(function () use ($entry, $data) {
            $locked = JournalEntry::query()->whereKey($entry->id)->lockForUpdate()->firstOrFail();
            if (! $locked->isDraft()) {
                throw FinancialOperationException::field('status', 'Only draft entries can be edited. Reverse a posted entry instead.', 409);
            }
            $lines = $this->normalise($locked->company_id, $data['lines'] ?? []);

            JournalLine::query()->where('journal_entry_id', $locked->id)->get()->each->delete();
            $this->writeLines($locked, $lines);

            $locked->forceFill([
                'date' => $data['date'],
                'memo' => isset($data['memo']) ? Str::limit((string) $data['memo'], 250) : null,
                'reference' => $data['reference'] ?? null,
                'total' => Money::str($this->sum($lines, 'debit')),
            ])->save();

            return $locked->load('lines');
        });
    }

    public function post(JournalEntry $entry, ?int $userId): JournalEntry
    {
        return DB::transaction(function () use ($entry, $userId) {
            $locked = JournalEntry::query()->withoutGlobalScopes()->whereKey($entry->id)->lockForUpdate()->firstOrFail();
            if (! $locked->isDraft()) {
                throw FinancialOperationException::field('status', "Entry {$locked->number} is already {$locked->status}.", 409);
            }

            $lines = JournalLine::query()->withoutGlobalScopes()->where('journal_entry_id', $locked->id)->get();
            $this->assertBalanced($locked->company_id, $lines->map(fn ($l) => [
                'ledger_account_id' => $l->ledger_account_id,
                'debit' => (string) $l->debit,
                'credit' => (string) $l->credit,
            ])->all(), requireActive: $locked->origin === 'manual');

            $this->periods->assertOpen($locked->company_id, $locked->date);

            $locked->forceFill([
                'status' => JournalEntry::POSTED,
                'posted_at' => now(),
                'posted_by' => $userId,
                'total' => Money::str($this->sum($lines->map(fn ($l) => ['debit' => (string) $l->debit])->all(), 'debit')),
            ])->save();

            if ($locked->origin === 'manual') {
                $this->audit->log('journal.posted', $locked, ['status' => 'draft'], ['status' => 'posted', 'total' => (string) $locked->total], "Posted {$locked->number}");
            }

            $entry->setRawAttributes($locked->getAttributes(), true);

            return $locked->load('lines');
        });
    }

    /**
     * Posts the mirror image of a posted entry and marks the original reversed.
     * Journals created from operational transactions must be reversed through the
     * transaction (so account balances stay in step) unless $internal is true.
     */
    public function reverse(JournalEntry $entry, string $reason, ?int $userId, ?string $date = null, bool $internal = false, ?Model $source = null): JournalEntry
    {
        return DB::transaction(function () use ($entry, $reason, $userId, $date, $internal, $source) {
            $original = JournalEntry::query()->withoutGlobalScopes()->whereKey($entry->id)->lockForUpdate()->firstOrFail();
            if ($original->status !== JournalEntry::POSTED) {
                throw FinancialOperationException::field('status', "Only posted entries can be reversed. {$original->number} is {$original->status}.", 409);
            }
            if ($original->reversal_of_id) {
                throw FinancialOperationException::field('status', 'A reversing entry cannot itself be reversed.', 409);
            }
            if (! $internal && $original->origin !== 'manual') {
                throw FinancialOperationException::field('status', 'This entry was created by a transaction. Reverse the transaction instead, so the account balance stays correct.', 409);
            }

            $company = Company::query()->findOrFail($original->company_id);
            $lines = JournalLine::query()->withoutGlobalScopes()->where('journal_entry_id', $original->id)->orderBy('line_no')->get();

            $reversal = $this->createDraft($company, [
                'date' => $date ?? now()->toDateString(),
                'currency' => $original->currency,
                'memo' => Str::limit("Reversal of {$original->number}: {$reason}", 250),
                'reference' => $original->reference,
                'reversal_of_id' => $original->id,
                'lines' => $lines->map(fn ($l) => [
                    'ledger_account_id' => $l->ledger_account_id,
                    'debit' => (string) $l->credit,
                    'credit' => (string) $l->debit,
                    'description' => $l->description,
                    'department_id' => $l->department_id,
                ])->all(),
            ], $userId, $original->origin === 'manual' ? 'reversal' : $original->origin, $source);

            $this->post($reversal, $userId);

            $original->forceFill([
                'status' => JournalEntry::REVERSED,
                'reversed_by_id' => $reversal->id,
                'reversal_reason' => Str::limit($reason, 250),
            ])->save();

            $this->audit->log('journal.reversed', $original, ['status' => 'posted'], ['status' => 'reversed', 'reversal' => $reversal->number, 'reason' => $reason], "Reversed {$original->number}");

            $entry->setRawAttributes($original->getAttributes(), true);

            return $reversal->fresh('lines');
        });
    }

    public function void(JournalEntry $entry, ?int $userId): JournalEntry
    {
        return DB::transaction(function () use ($entry, $userId) {
            $locked = JournalEntry::query()->whereKey($entry->id)->lockForUpdate()->firstOrFail();
            if (! $locked->isDraft()) {
                throw FinancialOperationException::field('status', 'Only drafts can be voided. Reverse a posted entry instead.', 409);
            }
            $locked->forceFill(['status' => JournalEntry::VOID, 'voided_at' => now(), 'voided_by' => $userId])->save();
            $this->audit->log('journal.voided', $locked, ['status' => 'draft'], ['status' => 'void'], "Voided {$locked->number}");

            return $locked;
        });
    }

    /** Validates and normalises input lines to 2 dp strings. Throws a field error on the first problem. */
    private function normalise(int $companyId, array $lines): array
    {
        $out = [];
        foreach (array_values($lines) as $i => $line) {
            $debit = Money::round($line['debit'] ?? '0');
            $credit = Money::round($line['credit'] ?? '0');
            if ($debit->isNegative() || $credit->isNegative()) {
                throw FinancialOperationException::field("lines.{$i}.debit", 'Amounts cannot be negative.');
            }
            if ($debit->isPositive() === $credit->isPositive()) {
                throw FinancialOperationException::field("lines.{$i}.debit", 'Enter either a debit or a credit on each line, not both.');
            }
            $out[] = [
                'ledger_account_id' => (int) $line['ledger_account_id'],
                'debit' => Money::str($debit),
                'credit' => Money::str($credit),
                'description' => isset($line['description']) ? Str::limit((string) $line['description'], 250) : null,
                'department_id' => $line['department_id'] ?? null,
            ];
        }

        // Drafts are kept balanced too, so a saved draft only needs the period check to post.
        $this->assertBalanced($companyId, $out, requireActive: true);

        return $out;
    }

    private function assertBalanced(int $companyId, array $lines, bool $requireActive): void
    {
        if (count($lines) < 2) {
            throw FinancialOperationException::field('lines', 'A journal entry needs at least two lines.');
        }

        $ids = array_unique(array_map(fn ($l) => (int) $l['ledger_account_id'], $lines));
        $accounts = LedgerAccount::query()->forCompany($companyId)->whereIn('id', $ids)->get()->keyBy('id');
        foreach ($lines as $i => $l) {
            $acc = $accounts->get((int) $l['ledger_account_id']);
            if (! $acc) {
                throw FinancialOperationException::field("lines.{$i}.ledger_account_id", 'Choose an account from your chart of accounts.');
            }
            if ($requireActive && ! $acc->is_active) {
                throw FinancialOperationException::field("lines.{$i}.ledger_account_id", "Account {$acc->code} {$acc->name} is inactive.");
            }
        }

        $debits = $this->sum($lines, 'debit');
        $credits = $this->sum($lines, 'credit');
        if (! $debits->isPositive()) {
            throw FinancialOperationException::field('lines', 'The entry total must be greater than zero.');
        }
        if (! $debits->isEqualTo($credits)) {
            throw FinancialOperationException::field('lines', 'Debits ('.Money::str($debits).') and credits ('.Money::str($credits).') must be equal.');
        }
    }

    private function sum(array $lines, string $side): BigDecimal
    {
        return Money::add(...array_map(fn ($l) => $l[$side] ?? '0', $lines));
    }

    private function writeLines(JournalEntry $entry, array $lines): void
    {
        foreach ($lines as $i => $l) {
            $line = new JournalLine;
            $line->forceFill([
                'company_id' => $entry->company_id,
                'journal_entry_id' => $entry->id,
                'ledger_account_id' => $l['ledger_account_id'],
                'line_no' => $i + 1,
                'debit' => $l['debit'],
                'credit' => $l['credit'],
                'description' => $l['description'] ?? null,
                'department_id' => $l['department_id'] ?? null,
            ])->save();
        }
    }
}
