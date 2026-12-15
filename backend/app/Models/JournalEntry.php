<?php

namespace App\Models;

use App\Traits\BelongsToCompany;
use App\Traits\HasUuid;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\MorphTo;

/**
 * A journal entry. Drafts can be edited or voided; once posted an entry is immutable
 * and can only be corrected by a reversing entry.
 */
class JournalEntry extends Model
{
    use BelongsToCompany, HasUuid;

    public const DRAFT = 'draft';
    public const POSTED = 'posted';
    public const REVERSED = 'reversed';
    public const VOID = 'void';

    /** Written only through JournalService. */
    protected $guarded = ['*'];

    /** Fields that may still change on a posted entry (status bookkeeping only). */
    private const POSTED_MUTABLE = ['status', 'reversed_by_id', 'reversal_reason', 'updated_at'];

    protected function casts(): array
    {
        return [
            'date' => 'date',
            'total' => 'decimal:2',
            'posted_at' => 'datetime',
            'voided_at' => 'datetime',
        ];
    }

    protected static function booted(): void
    {
        static::updating(function (JournalEntry $e) {
            if ($e->getOriginal('status') === self::DRAFT) {
                return;
            }
            foreach (array_keys($e->getDirty()) as $field) {
                if (! in_array($field, self::POSTED_MUTABLE, true)) {
                    throw new \LogicException("Posted journal entries are immutable ({$field}). Post a reversing entry instead.");
                }
            }
            if ($e->getOriginal('status') === self::POSTED && ! in_array($e->status, [self::POSTED, self::REVERSED], true)) {
                throw new \LogicException('A posted journal entry can only become reversed.');
            }
            if (in_array($e->getOriginal('status'), [self::REVERSED, self::VOID], true) && $e->isDirty('status')) {
                throw new \LogicException('Reversed or void journal entries cannot change status.');
            }
        });

        static::deleting(function (JournalEntry $e) {
            throw new \LogicException('Journal entries are never deleted. Void a draft or reverse a posted entry.');
        });
    }

    public function lines(): HasMany
    {
        return $this->hasMany(JournalLine::class)->orderBy('line_no');
    }

    public function source(): MorphTo
    {
        return $this->morphTo();
    }

    public function reversalOf(): BelongsTo
    {
        return $this->belongsTo(self::class, 'reversal_of_id');
    }

    public function reversedBy(): BelongsTo
    {
        return $this->belongsTo(self::class, 'reversed_by_id');
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    public function poster(): BelongsTo
    {
        return $this->belongsTo(User::class, 'posted_by');
    }

    public function isDraft(): bool
    {
        return $this->status === self::DRAFT;
    }
}
