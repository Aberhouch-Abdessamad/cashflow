<?php

namespace App\Models;

use App\Traits\BelongsToCompany;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** An account in the company's chart of accounts (double-entry layer). */
class LedgerAccount extends Model
{
    use BelongsToCompany;

    public const ASSET = 'asset';
    public const LIABILITY = 'liability';
    public const EQUITY = 'equity';
    public const REVENUE = 'revenue';
    public const EXPENSE = 'expense';

    public const TYPES = [self::ASSET, self::LIABILITY, self::EQUITY, self::REVENUE, self::EXPENSE];

    /** Normal balance side: debit-normal types grow with debits. */
    public const DEBIT_NORMAL = [self::ASSET, self::EXPENSE];

    protected $fillable = ['code', 'name', 'type', 'parent_id', 'is_active', 'description'];

    protected function casts(): array
    {
        return ['is_system' => 'boolean', 'is_active' => 'boolean'];
    }

    public function parent(): BelongsTo
    {
        return $this->belongsTo(self::class, 'parent_id');
    }

    public function financialAccount(): BelongsTo
    {
        return $this->belongsTo(FinancialAccount::class);
    }

    public function category(): BelongsTo
    {
        return $this->belongsTo(Category::class);
    }

    public function lines(): HasMany
    {
        return $this->hasMany(JournalLine::class);
    }

    public function isDebitNormal(): bool
    {
        return in_array($this->type, self::DEBIT_NORMAL, true);
    }
}
