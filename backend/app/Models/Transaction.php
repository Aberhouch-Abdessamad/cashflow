<?php

namespace App\Models;

use App\Traits\BelongsToCompany;
use App\Traits\HasAttachments;
use App\Traits\HasUuid;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\MorphTo;

/**
 * An immutable ledger entry. Posted entries are never edited or deleted;
 * corrections are made with reversal / adjustment entries.
 */
class Transaction extends Model
{
    use BelongsToCompany, HasAttachments, HasUuid;

    public const TYPE_INCOME = 'income';
    public const TYPE_EXPENSE = 'expense';
    public const TYPE_TRANSFER = 'transfer';
    public const TYPE_ADJUSTMENT = 'adjustment';
    public const TYPE_REVERSAL = 'reversal';

    public const IN = 'in';
    public const OUT = 'out';

    /** Nothing is mass assignable: entries are created only by LedgerService via forceFill. */
    protected $guarded = ['*'];

    protected function casts(): array
    {
        return [
            'amount' => 'decimal:2',
            'tax_amount' => 'decimal:2',
            'balance_after' => 'decimal:2',
            'date' => 'date',
        ];
    }

    protected static function booted(): void
    {
        static::updating(function (Transaction $tx) {
            $immutable = ['amount', 'direction', 'financial_account_id', 'balance_after', 'type', 'date', 'company_id'];
            foreach ($immutable as $field) {
                if ($tx->isDirty($field)) {
                    throw new \LogicException("Posted transactions are immutable ({$field}). Use a reversal.");
                }
            }
        });

        static::deleting(function () {
            throw new \LogicException('Posted transactions cannot be deleted. Use a reversal.');
        });
    }

    public function account(): BelongsTo
    {
        return $this->belongsTo(FinancialAccount::class, 'financial_account_id');
    }

    public function category(): BelongsTo
    {
        return $this->belongsTo(Category::class);
    }

    public function department(): BelongsTo
    {
        return $this->belongsTo(Department::class);
    }

    public function customer(): BelongsTo
    {
        return $this->belongsTo(Customer::class)->withTrashed();
    }

    public function supplier(): BelongsTo
    {
        return $this->belongsTo(Supplier::class)->withTrashed();
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    public function source(): MorphTo
    {
        return $this->morphTo();
    }

    public function reversalOf(): BelongsTo
    {
        return $this->belongsTo(Transaction::class, 'reversal_of_id');
    }

    public function reversedBy(): BelongsTo
    {
        return $this->belongsTo(Transaction::class, 'reversed_by_id');
    }

    /** Signed amount from the account's perspective. */
    public function signedAmount(): string
    {
        return $this->direction === self::IN ? (string) $this->amount : '-'.$this->amount;
    }

    /**
     * Entries that count as real income / expense in reports:
     * transfers and reversed pairs are excluded (a reversed entry and its reversal cancel out).
     */
    public function scopeReportable(Builder $q): Builder
    {
        return $q->whereIn($this->qualifyColumn('type'), [self::TYPE_INCOME, self::TYPE_EXPENSE])
            ->where($this->qualifyColumn('status'), 'posted');
    }
}
