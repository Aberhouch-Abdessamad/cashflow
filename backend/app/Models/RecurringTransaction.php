<?php

namespace App\Models;

use App\Traits\BelongsToCompany;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class RecurringTransaction extends Model
{
    use BelongsToCompany;

    public const FREQUENCIES = ['daily', 'weekly', 'monthly', 'quarterly', 'yearly'];

    protected $fillable = [
        'name', 'type', 'financial_account_id', 'category_id', 'customer_id', 'supplier_id', 'department_id',
        'amount', 'description', 'frequency', 'start_date', 'end_date', 'max_occurrences',
    ];

    protected function casts(): array
    {
        return [
            'amount' => 'decimal:2',
            'start_date' => 'date',
            'end_date' => 'date',
            'next_run_date' => 'date',
            'last_run_date' => 'date',
            'occurrences_count' => 'integer',
            'max_occurrences' => 'integer',
            'failure_count' => 'integer',
        ];
    }

    public function account(): BelongsTo
    {
        return $this->belongsTo(FinancialAccount::class, 'financial_account_id');
    }

    public function category(): BelongsTo
    {
        return $this->belongsTo(Category::class);
    }

    public function customer(): BelongsTo
    {
        return $this->belongsTo(Customer::class)->withTrashed();
    }

    public function supplier(): BelongsTo
    {
        return $this->belongsTo(Supplier::class)->withTrashed();
    }

    public function executions(): HasMany
    {
        return $this->hasMany(RecurringExecution::class)->latest('scheduled_for');
    }
}
