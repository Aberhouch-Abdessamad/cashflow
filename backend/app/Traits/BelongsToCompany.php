<?php

namespace App\Traits;

use App\Models\Company;
use App\Support\CurrentCompany;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Tenant isolation for company-owned models.
 *
 * - Every query is automatically constrained to the current company (when one is resolved).
 * - company_id is filled from the current company on create and can never be mass-assigned
 *   to another tenant.
 * Route-model binding goes through this scope, so a record from another company resolves to 404.
 */
trait BelongsToCompany
{
    public static function bootBelongsToCompany(): void
    {
        static::addGlobalScope('company', function (Builder $builder) {
            $companyId = app(CurrentCompany::class)->id();
            if ($companyId !== null) {
                $builder->where($builder->getModel()->qualifyColumn('company_id'), $companyId);
            }
        });

        static::creating(function ($model) {
            $companyId = app(CurrentCompany::class)->id();
            if ($companyId !== null) {
                $model->company_id = $companyId;
            }

            if (empty($model->company_id)) {
                throw new \LogicException(static::class.' requires a company context.');
            }
        });
    }

    public function company(): BelongsTo
    {
        return $this->belongsTo(Company::class);
    }

    public function scopeForCompany(Builder $query, int $companyId): Builder
    {
        return $query->withoutGlobalScope('company')->where($this->qualifyColumn('company_id'), $companyId);
    }
}
