<?php

namespace App\Models;

use App\Traits\BelongsToCompany;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class FinancialAccount extends Model
{
    use BelongsToCompany, HasFactory;

    public const TYPES = ['cash', 'bank', 'mobile_money', 'credit_card', 'other'];

    /** opening_balance / current_balance are managed exclusively by the ledger services. */
    protected $fillable = ['name', 'type', 'currency', 'bank_name', 'account_number', 'color', 'is_active', 'description'];

    protected $hidden = ['account_number'];

    protected function casts(): array
    {
        return [
            'opening_balance' => 'decimal:2',
            'current_balance' => 'decimal:2',
            'last_reconciled_balance' => 'decimal:2',
            'opening_date' => 'date',
            'last_reconciled_at' => 'date',
            'is_active' => 'boolean',
            'account_number' => 'encrypted',
        ];
    }

    public function transactions(): HasMany
    {
        return $this->hasMany(Transaction::class);
    }

    public function reconciliations(): HasMany
    {
        return $this->hasMany(Reconciliation::class);
    }
}
