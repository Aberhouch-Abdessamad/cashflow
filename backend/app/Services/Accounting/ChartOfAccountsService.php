<?php

namespace App\Services\Accounting;

use App\Models\Category;
use App\Models\Company;
use App\Models\FinancialAccount;
use App\Models\LedgerAccount;

/**
 * Builds and maintains the chart of accounts.
 *
 * System accounts (bank accounts, receivables, payables, tax, equity, clearing, defaults)
 * are created from a template and linked to operational records, so posting never has
 * to guess which account to use. All methods take an explicit company id and bypass the
 * tenant scope, because they also run from queued jobs and console commands.
 */
class ChartOfAccountsService
{
    /** code => [name, type, subtype] */
    public const TEMPLATE = [
        '1000' => ['Cash and bank', LedgerAccount::ASSET, 'bank_parent'],
        '1200' => ['Accounts receivable', LedgerAccount::ASSET, 'receivable'],
        '1900' => ['Transfers in transit', LedgerAccount::ASSET, 'clearing'],
        '2000' => ['Accounts payable', LedgerAccount::LIABILITY, 'payable'],
        '2200' => ['Sales tax', LedgerAccount::LIABILITY, 'tax'],
        '3000' => ['Opening balance equity', LedgerAccount::EQUITY, 'opening_balance'],
        '3100' => ['Retained earnings', LedgerAccount::EQUITY, 'retained_earnings'],
        '4000' => ['Revenue', LedgerAccount::REVENUE, 'revenue_parent'],
        '4900' => ['Uncategorized income', LedgerAccount::REVENUE, 'default_revenue'],
        '6000' => ['Operating expenses', LedgerAccount::EXPENSE, 'expense_parent'],
        '6900' => ['Uncategorized expense', LedgerAccount::EXPENSE, 'default_expense'],
        '6950' => ['Balance adjustments', LedgerAccount::EXPENSE, 'adjustment'],
    ];

    public function install(Company $company): void
    {
        foreach (self::TEMPLATE as $code => [$name, $type, $subtype]) {
            $exists = LedgerAccount::query()->forCompany($company->id)->where('subtype', $subtype)->exists();
            if (! $exists) {
                $this->create($company->id, $code, $name, $type, ['subtype' => $subtype, 'is_system' => true]);
            }
        }

        FinancialAccount::query()->withoutGlobalScopes()->where('company_id', $company->id)->orderBy('id')->get()
            ->each(fn (FinancialAccount $a) => $this->forFinancialAccount($a));

        Category::query()->withoutGlobalScopes()->where('company_id', $company->id)->orderBy('id')->get()
            ->each(fn (Category $c) => $this->forCategory($c));
    }

    public function system(int $companyId, string $subtype): LedgerAccount
    {
        $account = LedgerAccount::query()->forCompany($companyId)->where('subtype', $subtype)->first();
        if ($account) {
            return $account;
        }

        foreach (self::TEMPLATE as $code => [$name, $type, $sub]) {
            if ($sub === $subtype) {
                return $this->create($companyId, $this->freeCode($companyId, $code), $name, $type, ['subtype' => $subtype, 'is_system' => true]);
            }
        }

        throw new \InvalidArgumentException("Unknown system account [{$subtype}].");
    }

    /** The asset (or liability, for credit cards) account that mirrors a financial account. */
    public function forFinancialAccount(FinancialAccount $fa): LedgerAccount
    {
        $existing = LedgerAccount::query()->forCompany($fa->company_id)->where('financial_account_id', $fa->id)->first();
        if ($existing) {
            return $existing;
        }

        $isCard = $fa->type === 'credit_card';
        $parent = $isCard ? null : $this->system($fa->company_id, 'bank_parent');

        return $this->create(
            $fa->company_id,
            $this->freeCode($fa->company_id, $isCard ? '2100' : '1010'),
            $fa->name,
            $isCard ? LedgerAccount::LIABILITY : LedgerAccount::ASSET,
            ['subtype' => 'bank', 'is_system' => true, 'financial_account_id' => $fa->id, 'parent_id' => $parent?->id],
        );
    }

    /** Revenue or expense account for an operational category. */
    public function forCategory(Category $category): LedgerAccount
    {
        $existing = LedgerAccount::query()->forCompany($category->company_id)->where('category_id', $category->id)->first();
        if ($existing) {
            return $existing;
        }

        $income = $category->type === 'income';
        $parent = $this->system($category->company_id, $income ? 'revenue_parent' : 'expense_parent');

        return $this->create(
            $category->company_id,
            $this->freeCode($category->company_id, $income ? '4010' : '6010'),
            $category->name,
            $income ? LedgerAccount::REVENUE : LedgerAccount::EXPENSE,
            ['category_id' => $category->id, 'parent_id' => $parent->id],
        );
    }

    /** First unused numeric code at or after $start, stepping by 10. */
    public function freeCode(int $companyId, string $start): string
    {
        $used = LedgerAccount::query()->forCompany($companyId)->pluck('code')->flip();
        $code = (int) $start;
        while ($used->has((string) $code)) {
            $code += 10;
        }

        return (string) $code;
    }

    private function create(int $companyId, string $code, string $name, string $type, array $attrs): LedgerAccount
    {
        $account = new LedgerAccount;
        $account->forceFill(array_merge([
            'company_id' => $companyId,
            'code' => $code,
            'name' => $name,
            'type' => $type,
            'is_active' => true,
        ], $attrs));
        // company_id is set explicitly; the tenant trait keeps it when a context exists.
        $account->save();

        return $account;
    }
}
