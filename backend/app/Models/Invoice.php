<?php

namespace App\Models;

use App\Traits\BelongsToCompany;
use App\Traits\HasAttachments;
use App\Traits\HasUuid;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Invoice extends Model
{
    use BelongsToCompany, HasAttachments, HasFactory, HasUuid;

    public const DRAFT = 'draft';
    public const SENT = 'sent';
    public const PARTIALLY_PAID = 'partially_paid';
    public const PAID = 'paid';
    public const OVERDUE = 'overdue';
    public const VOID = 'void';

    public const OPEN_STATUSES = [self::SENT, self::PARTIALLY_PAID, self::OVERDUE];

    /** Totals are never mass assignable: they are computed by InvoiceCalculator. */
    protected $fillable = [
        'customer_id', 'issue_date', 'due_date', 'currency', 'discount_type', 'discount_value',
        'reference', 'notes', 'terms',
    ];

    protected function casts(): array
    {
        return [
            'issue_date' => 'date',
            'due_date' => 'date',
            'discount_value' => 'decimal:2',
            'subtotal' => 'decimal:2',
            'discount_total' => 'decimal:2',
            'tax_total' => 'decimal:2',
            'total' => 'decimal:2',
            'amount_paid' => 'decimal:2',
            'balance_due' => 'decimal:2',
            'sent_at' => 'datetime',
            'paid_at' => 'datetime',
            'voided_at' => 'datetime',
            'overdue_notified_at' => 'datetime',
        ];
    }

    public function customer(): BelongsTo
    {
        return $this->belongsTo(Customer::class)->withTrashed();
    }

    public function items(): HasMany
    {
        return $this->hasMany(InvoiceItem::class)->orderBy('position');
    }

    public function payments(): HasMany
    {
        return $this->hasMany(InvoicePayment::class)->latest('payment_date');
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    public function isEditable(): bool
    {
        return $this->status === self::DRAFT;
    }

    public function isOpen(): bool
    {
        return in_array($this->status, self::OPEN_STATUSES, true);
    }

    public function scopeOpen(Builder $q): Builder
    {
        return $q->whereIn('status', self::OPEN_STATUSES);
    }
}
