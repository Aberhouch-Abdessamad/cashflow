<?php

namespace Database\Seeders;

use App\Models\Plan;
use Illuminate\Database\Seeder;

class PlanSeeder extends Seeder
{
    public function run(): void
    {
        $plans = [
            [
                'name' => 'Starter', 'slug' => 'starter', 'sort_order' => 1,
                'description' => 'For freelancers and very small teams getting their finances in order.',
                'price_monthly' => '19.00', 'price_yearly' => '190.00',
                'max_users' => 3, 'max_accounts' => 5, 'max_invoices_per_month' => 50,
                'features' => ['Up to 3 team members', '5 financial accounts', '50 invoices / month', 'Expense approvals', 'Core reports'],
            ],
            [
                'name' => 'Growth', 'slug' => 'growth', 'sort_order' => 2, 'is_featured' => true,
                'description' => 'For growing businesses that need budgets, forecasting and automation.',
                'price_monthly' => '49.00', 'price_yearly' => '490.00',
                'max_users' => 15, 'max_accounts' => 25, 'max_invoices_per_month' => 500,
                'features' => ['Up to 15 team members', '25 financial accounts', '500 invoices / month', 'Budgets & alerts', 'Recurring transactions', 'Cash flow forecasting', 'PDF & Excel exports'],
            ],
            [
                'name' => 'Scale', 'slug' => 'scale', 'sort_order' => 3,
                'description' => 'For finance teams running multiple departments and entities.',
                'price_monthly' => '129.00', 'price_yearly' => '1290.00',
                'max_users' => null, 'max_accounts' => null, 'max_invoices_per_month' => null,
                'features' => ['Unlimited team members', 'Unlimited accounts', 'Unlimited invoices', 'Department budgets', 'Audit logs', 'Priority support'],
            ],
        ];

        foreach ($plans as $plan) {
            Plan::query()->updateOrCreate(['slug' => $plan['slug']], $plan + [
                'currency' => 'USD', 'is_active' => true, 'is_public' => true, 'is_featured' => $plan['is_featured'] ?? false,
            ]);
        }
    }
}
