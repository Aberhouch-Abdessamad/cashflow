<?php

namespace App\Services;

use App\Models\Category;
use App\Models\Company;
use App\Models\FinancialAccount;
use App\Models\Plan;
use App\Models\PlatformSetting;
use App\Models\Subscription;
use App\Models\User;
use App\Support\CurrentCompany;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class CompanyService
{
    private const DEFAULT_CATEGORIES = [
        'income' => [
            ['Sales', '#16A36A'], ['Services', '#2563EB'], ['Consulting', '#0EA5E9'],
            ['Interest', '#8B5CF6'], ['Other income', '#64748B'],
        ],
        'expense' => [
            ['Salaries', '#DC4C4C'], ['Rent', '#F59E0B'], ['Utilities', '#0EA5E9'], ['Software', '#6366F1'],
            ['Marketing', '#EC4899'], ['Office supplies', '#14B8A6'], ['Travel', '#F97316'],
            ['Professional fees', '#8B5CF6'], ['Taxes & fees', '#64748B'], ['Other expenses', '#94A3B8'],
        ],
    ];

    public function __construct(private RoleService $roles, private AuditLogger $audit, private CurrentCompany $current) {}

    /** Creates a company, makes $owner its owner, seeds defaults and starts a trial subscription. */
    public function create(User $owner, array $data): Company
    {
        return DB::transaction(function () use ($owner, $data) {
            $company = new Company;
            $company->fill(array_intersect_key($data, array_flip($company->getFillable())));
            $company->forceFill([
                'slug' => $this->uniqueSlug($data['name']),
                'owner_id' => $owner->id,
                'status' => 'active',
                'currency' => strtoupper($data['currency'] ?? PlatformSetting::get('default_currency', 'USD')),
            ])->save();

            $company->users()->attach($owner->id, ['status' => 'active', 'joined_at' => now(), 'job_title' => $data['job_title'] ?? null]);
            $this->roles->assign($owner, $company, 'owner');

            $previous = $this->current->get();
            $this->current->set($company);
            try {
                $this->seedDefaults($company);
            } finally {
                $this->current->set($previous);
            }

            $this->startTrial($company);

            if (! $owner->current_company_id) {
                $owner->forceFill(['current_company_id' => $company->id])->save();
            }

            $this->audit->log('company.created', $company, [], ['name' => $company->name], null, $company->id, $owner->id);

            return $company;
        });
    }

    public function startTrial(Company $company, ?string $planSlug = null): Subscription
    {
        $slug = $planSlug ?: PlatformSetting::get('default_plan', config('flowcash.default_plan'));
        $plan = Plan::query()->where('slug', $slug)->first() ?? Plan::query()->where('is_active', true)->orderBy('sort_order')->first();

        if (! $plan) {
            $plan = Plan::query()->create([
                'name' => 'Starter', 'slug' => 'starter', 'price_monthly' => '0.00', 'price_yearly' => '0.00',
                'currency' => 'USD', 'max_users' => 3, 'max_accounts' => 5, 'is_active' => true,
            ]);
        }

        $days = (int) PlatformSetting::get('trial_days', config('flowcash.trial_days'));

        $sub = new Subscription;
        $sub->forceFill([
            'company_id' => $company->id,
            'plan_id' => $plan->id,
            'status' => 'trialing',
            'billing_cycle' => 'monthly',
            'amount' => $plan->price_monthly,
            'currency' => $plan->currency,
            'trial_ends_at' => now()->addDays($days),
            'starts_at' => now(),
        ])->save();

        return $sub;
    }

    private function seedDefaults(Company $company): void
    {
        foreach (self::DEFAULT_CATEGORIES as $type => $items) {
            foreach ($items as [$name, $color]) {
                Category::query()->forceCreate([
                    'company_id' => $company->id, 'name' => $name, 'type' => $type, 'color' => $color, 'is_active' => true,
                ]);
            }
        }

        FinancialAccount::query()->forceCreate([
            'company_id' => $company->id,
            'name' => 'Cash',
            'type' => 'cash',
            'currency' => $company->currency,
            'opening_balance' => '0.00',
            'current_balance' => '0.00',
            'opening_date' => now()->toDateString(),
            'color' => '#16A36A',
            'is_active' => true,
        ]);
    }

    private function uniqueSlug(string $name): string
    {
        $base = Str::slug($name) ?: 'company';
        $slug = $base;
        $i = 2;
        while (Company::withTrashed()->where('slug', $slug)->exists()) {
            $slug = $base.'-'.$i++;
        }

        return $slug;
    }
}
