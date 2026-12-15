<?php

namespace App\Models;

use App\Traits\HasUuid;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Database\Eloquent\SoftDeletes;

class Company extends Model
{
    use HasFactory, HasUuid, SoftDeletes;

    protected $fillable = [
        'name', 'email', 'phone', 'website', 'address', 'city', 'country', 'tax_number', 'industry',
        'currency', 'fiscal_year_start', 'invoice_prefix', 'default_payment_terms', 'default_tax_rate',
        'invoice_notes', 'invoice_terms', 'expense_prefix',
    ];

    protected function casts(): array
    {
        return [
            'fiscal_year_start' => 'integer',
            'next_invoice_number' => 'integer',
            'next_expense_number' => 'integer',
            'default_payment_terms' => 'integer',
            'default_tax_rate' => 'decimal:2',
            'accounting_enabled' => 'boolean',
            'accounting_enabled_at' => 'datetime',
        ];
    }

    public function owner(): BelongsTo
    {
        return $this->belongsTo(User::class, 'owner_id');
    }

    public function users(): BelongsToMany
    {
        return $this->belongsToMany(User::class)
            ->using(CompanyUser::class)
            ->withPivot(['id', 'department_id', 'job_title', 'status', 'joined_at', 'invited_by'])
            ->withTimestamps();
    }

    public function subscriptions(): HasMany
    {
        return $this->hasMany(Subscription::class);
    }

    public function subscription(): HasOne
    {
        return $this->hasOne(Subscription::class)->latestOfMany();
    }

    public function financialAccounts(): HasMany
    {
        return $this->hasMany(FinancialAccount::class);
    }

    public function isActive(): bool
    {
        return $this->status === 'active';
    }

    public function logoUrl(): ?string
    {
        return $this->logo_path ? url('/api/v1/media/logos/'.$this->uuid.'?v='.substr(md5($this->logo_path), 0, 8)) : null;
    }
}
