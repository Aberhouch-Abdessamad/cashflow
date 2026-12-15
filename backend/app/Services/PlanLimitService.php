<?php

namespace App\Services;

use App\Exceptions\FinancialOperationException;
use App\Models\Company;
use App\Models\CompanyInvitation;
use App\Models\FinancialAccount;
use App\Models\Invoice;

/**
 * Enforces subscription plan limits (users, accounts, invoices per month).
 */
class PlanLimitService
{
    public function ensureCanAddUser(Company $company): void
    {
        $max = $company->subscription?->plan?->max_users;
        if ($max === null) {
            return;
        }

        $members = $company->users()->wherePivot('status', 'active')->count();
        $pending = CompanyInvitation::query()->forCompany($company->id)->whereNull('accepted_at')->where('expires_at', '>', now())->count();

        if ($members + $pending >= $max) {
            throw new FinancialOperationException("Your plan allows up to {$max} team members. Upgrade to invite more.", [], 402);
        }
    }

    public function ensureCanAddAccount(Company $company): void
    {
        $max = $company->subscription?->plan?->max_accounts;
        if ($max !== null && FinancialAccount::query()->forCompany($company->id)->count() >= $max) {
            throw new FinancialOperationException("Your plan allows up to {$max} financial accounts. Upgrade to add more.", [], 402);
        }
    }

    public function ensureCanCreateInvoice(Company $company): void
    {
        $max = $company->subscription?->plan?->max_invoices_per_month;
        if ($max === null) {
            return;
        }

        $count = Invoice::query()->forCompany($company->id)
            ->where('created_at', '>=', now()->startOfMonth())
            ->count();

        if ($count >= $max) {
            throw new FinancialOperationException("Your plan allows {$max} invoices per month. Upgrade to create more.", [], 402);
        }
    }

    public function usage(Company $company): array
    {
        $plan = $company->subscription?->plan;

        return [
            'users' => ['used' => $company->users()->wherePivot('status', 'active')->count(), 'limit' => $plan?->max_users],
            'accounts' => ['used' => FinancialAccount::query()->forCompany($company->id)->count(), 'limit' => $plan?->max_accounts],
            'invoices_this_month' => [
                'used' => Invoice::query()->forCompany($company->id)->where('created_at', '>=', now()->startOfMonth())->count(),
                'limit' => $plan?->max_invoices_per_month,
            ],
        ];
    }
}
