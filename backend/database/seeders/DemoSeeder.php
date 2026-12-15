<?php

namespace Database\Seeders;

use App\Models\Budget;
use App\Models\Category;
use App\Models\Company;
use App\Models\Customer;
use App\Models\Department;
use App\Models\FinancialAccount;
use App\Models\RecurringTransaction;
use App\Models\Supplier;
use App\Models\Transaction;
use App\Models\User;
use App\Services\CompanyService;
use App\Services\ExpenseService;
use App\Services\InvoiceService;
use App\Services\LedgerService;
use App\Services\RecurringService;
use App\Services\RoleService;
use App\Services\TransferService;
use App\Support\CurrentCompany;
use Carbon\CarbonImmutable;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\Auth;

/**
 * Demo workspace with realistic history. Every balance-affecting record goes through
 * the real services so ledger, balances and documents are consistent.
 *
 * Login: demo@flowcash.app / Password123   (also: finance@ / manager@ / employee@ flowcash.app)
 */
class DemoSeeder extends Seeder
{
    public function run(
        CompanyService $companies,
        RoleService $roles,
        LedgerService $ledger,
        InvoiceService $invoices,
        ExpenseService $expenses,
        TransferService $transfers,
        RecurringService $recurring,
        CurrentCompany $current,
    ): void {
        if (User::query()->where('email', 'demo@flowcash.app')->exists()) {
            $this->command?->info('Demo data already present — skipping.');

            return;
        }

        mt_srand(42);
        $owner = $this->user('Sara Bennani', 'demo@flowcash.app');
        Auth::setUser($owner);

        $company = $companies->create($owner, [
            'name' => 'Atlas Digital Studio', 'currency' => 'USD', 'country' => 'MA', 'industry' => 'Agency',
            'email' => 'hello@atlasdigital.example', 'city' => 'Casablanca',
        ]);
        $company->forceFill(['tax_number' => 'MA-00123456', 'default_tax_rate' => '20.00', 'address' => '12 Boulevard d\'Anfa',
            'invoice_terms' => "Payment due within 30 days.\nBank: Atlas Bank — IBAN MA00 0000 0000 0000 0000 0000"])->save();
        $growth = \App\Models\Plan::query()->where('slug', 'growth')->first();
        $company->subscription->forceFill(array_filter([
            'status' => 'active', 'trial_ends_at' => null, 'ends_at' => now()->addMonths(6),
            'plan_id' => $growth?->id, 'amount' => $growth?->price_monthly,
        ], fn ($v) => $v !== null) + ['trial_ends_at' => null])->save();

        $current->set($company);
        setPermissionsTeamId($company->id);

        $team = [
            ['Youssef Amrani', 'finance@flowcash.app', 'accountant'],
            ['Lina Haddad', 'manager@flowcash.app', 'manager'],
            ['Omar Tazi', 'employee@flowcash.app', 'employee'],
        ];
        $members = [];
        foreach ($team as [$name, $email, $role]) {
            $u = $this->user($name, $email);
            $company->users()->attach($u->id, ['status' => 'active', 'joined_at' => now()]);
            $roles->assign($u, $company, $role);
            $u->forceFill(['current_company_id' => $company->id])->save();
            $members[$role] = $u;
        }

        $depts = collect(['Operations', 'Marketing', 'Engineering'])->mapWithKeys(fn ($n) => [$n => Department::query()->create(['name' => $n, 'is_active' => true])]);

        $start = CarbonImmutable::today()->subMonthsNoOverflow(7)->startOfMonth();
        $cash = FinancialAccount::query()->where('name', 'Cash')->first();
        $bank = $this->account('Atlas Bank — Operating', 'bank', '45000.00', $start, 'Atlas Bank', '#2563EB');
        $savings = $this->account('Reserve Savings', 'bank', '20000.00', $start, 'Atlas Bank', '#16A36A');
        $card = $this->account('Corporate Card', 'credit_card', '0.00', $start, 'Visa', '#DC4C4C');

        $cat = fn ($name, $type) => Category::query()->where('name', $name)->where('type', $type)->value('id');

        $customers = collect([
            ['Nova Retail Group', 'ap@novaretail.example'], ['Kenza Hotels', 'finance@kenzahotels.example'],
            ['Brightline Logistics', 'billing@brightline.example'], ['Medina Foods', 'accounts@medinafoods.example'],
            ['Orion Fintech', 'payables@orionfintech.example'], ['Sahara Travel Co.', 'finance@saharatravel.example'],
        ])->map(fn ($c) => Customer::query()->create(['name' => $c[0], 'email' => $c[1], 'country' => 'MA', 'payment_terms' => 30, 'is_active' => true]));

        $suppliers = collect(['CloudHost Pro', 'Casablanca Office Rentals', 'AdReach Media', 'PrintWorks', 'TeleMaroc'])
            ->map(fn ($n) => Supplier::query()->create(['name' => $n, 'is_active' => true]));

        // Transfers to fund petty cash
        $transfers->transfer($bank->id, $cash->id, '1500.00', $start->addDays(2)->toDateString(), 'Petty cash top-up');

        // Invoices across the period (sent, partially paid, paid, overdue)
        $services = [['Website redesign', '4800.00'], ['Monthly retainer', '2500.00'], ['Brand identity package', '3200.00'],
            ['SEO campaign', '1450.00'], ['Mobile app sprint', '6200.00'], ['Content production', '900.00']];
        for ($m = 0; $m < 7; $m++) {
            $monthStart = $start->addMonthsNoOverflow($m);
            foreach (range(1, 3) as $k) {
                $issue = $monthStart->addDays(mt_rand(0, 20));
                if ($issue->gt(CarbonImmutable::today())) {
                    continue;
                }
                [$desc, $price] = $services[mt_rand(0, count($services) - 1)];
                $inv = $invoices->create([
                    'customer_id' => $customers->random()->id,
                    'issue_date' => $issue->toDateString(),
                    'due_date' => $issue->addDays(30)->toDateString(),
                    'items' => [
                        ['description' => $desc, 'quantity' => '1', 'unit_price' => $price, 'tax_rate' => '20'],
                        ['description' => 'Project management', 'quantity' => (string) mt_rand(4, 12), 'unit_price' => '65.00', 'tax_rate' => '20'],
                    ],
                ], $owner);
                $invoices->send($inv, false);

                $age = $issue->diffInDays(CarbonImmutable::today());
                $roll = mt_rand(1, 10);
                if ($age > 20 && $roll <= 7) {
                    $payDate = $issue->addDays(mt_rand(10, min(45, (int) $age)));
                    $payDate = $payDate->gt(CarbonImmutable::today()) ? CarbonImmutable::today() : $payDate;
                    $amount = $roll <= 5 ? (string) $inv->balance_due : \App\Support\Money::str(\App\Support\Money::div((string) $inv->balance_due, '2'));
                    $invoices->recordPayment($inv, [
                        'amount' => $amount, 'financial_account_id' => $bank->id,
                        'payment_date' => $payDate->toDateString(), 'method' => 'bank_transfer',
                    ], $members['accountant']);
                }
                $invoices->refreshStatus($inv->refresh());
            }

            // Operating expenses through the approval workflow
            $lines = [
                ['Office rent', 'Rent', 'Casablanca Office Rentals', '3800.00', 'Operations'],
                ['Cloud hosting', 'Software', 'CloudHost Pro', (string) (420 + mt_rand(0, 80)).'.00', 'Engineering'],
                ['Ad campaign', 'Marketing', 'AdReach Media', (string) (900 + mt_rand(0, 1200)).'.00', 'Marketing'],
                ['Internet & phones', 'Utilities', 'TeleMaroc', '310.00', 'Operations'],
            ];
            foreach ($lines as $i => [$title, $category, $supplier, $amount, $dept]) {
                $date = $monthStart->addDays(3 + $i * 4);
                if ($date->gt(CarbonImmutable::today())) {
                    continue;
                }
                Auth::setUser($members['employee']);
                $exp = $expenses->submit([
                    'title' => "{$title} — {$monthStart->format('M Y')}",
                    'amount' => $amount,
                    'expense_date' => $date->toDateString(),
                    'category_id' => $cat($category, 'expense'),
                    'supplier_id' => $suppliers->firstWhere('name', $supplier)->id,
                    'department_id' => $depts[$dept]->id,
                    'vendor_invoice_number' => strtoupper(substr($supplier, 0, 3)).'-'.$monthStart->format('ym').'-'.$i,
                ], $members['employee']);
                Auth::setUser($owner);

                if ($m < 6 || $i < 2) {
                    $expenses->approve($exp, $members['manager']);
                    if ($m < 6) {
                        $expenses->process($exp, $members['accountant'], $i === 2 ? $card->id : $bank->id, $date->addDays(2)->min(CarbonImmutable::today())->toDateString(), 'bank_transfer');
                    }
                }
            }

            // Payroll + small cash spend directly in the ledger
            $payday = $monthStart->addDays(27);
            if ($payday->lte(CarbonImmutable::today())) {
                $ledger->post($bank, Transaction::TYPE_EXPENSE, Transaction::OUT, '9800.00', [
                    'category_id' => $cat('Salaries', 'expense'), 'date' => $payday->toDateString(), 'description' => 'Payroll '.$monthStart->format('F Y'),
                ]);
            }
            $cashDay = $monthStart->addDays(12);
            if ($cashDay->lte(CarbonImmutable::today())) {
                $ledger->post($cash, Transaction::TYPE_EXPENSE, Transaction::OUT, (string) mt_rand(40, 160).'.00', [
                    'category_id' => $cat('Office supplies', 'expense'), 'date' => $cashDay->toDateString(), 'description' => 'Office supplies',
                ]);
                $ledger->post($savings, Transaction::TYPE_INCOME, Transaction::IN, (string) mt_rand(30, 60).'.00', [
                    'category_id' => $cat('Interest', 'income'), 'date' => $monthStart->endOfMonth()->min(CarbonImmutable::today())->toDateString(), 'description' => 'Interest earned',
                ]);
            }
        }

        // A reversed transaction to demonstrate controlled corrections
        $mistake = $ledger->post($bank, Transaction::TYPE_EXPENSE, Transaction::OUT, '250.00', [
            'category_id' => $cat('Travel', 'expense'), 'date' => CarbonImmutable::today()->subDays(5)->toDateString(), 'description' => 'Duplicate taxi charge',
        ]);
        $ledger->reverse($mistake, 'Duplicate entry');

        // Budgets for the current month & year
        $thisMonth = CarbonImmutable::today()->startOfMonth();
        foreach ([['Marketing spend', 'Marketing', '2000.00', 'Marketing'], ['Software & hosting', 'Software', '600.00', 'Engineering'], ['Office & utilities', 'Utilities', '500.00', 'Operations']] as [$name, $category, $amount, $dept]) {
            Budget::query()->forceCreate([
                'company_id' => $company->id, 'name' => $name, 'period_type' => 'monthly',
                'start_date' => $thisMonth->toDateString(), 'end_date' => $thisMonth->endOfMonth()->toDateString(),
                'category_id' => $cat($category, 'expense'), 'department_id' => $depts[$dept]->id,
                'amount' => $amount, 'alert_threshold' => 80, 'hard_limit' => false, 'is_active' => true, 'created_by' => $owner->id,
            ]);
        }
        Budget::query()->forceCreate([
            'company_id' => $company->id, 'name' => 'Annual operating budget', 'period_type' => 'yearly',
            'start_date' => $thisMonth->startOfYear()->toDateString(), 'end_date' => $thisMonth->endOfYear()->toDateString(),
            'amount' => '180000.00', 'alert_threshold' => 85, 'hard_limit' => false, 'is_active' => true, 'created_by' => $owner->id,
        ]);

        // Recurring templates (start next month so seeding doesn't post them)
        foreach ([
            ['Office rent', 'expense', '3800.00', 'monthly', 'Rent'],
            ['Retainer — Orion Fintech', 'income', '2500.00', 'monthly', 'Services'],
            ['Accounting software', 'expense', '79.00', 'monthly', 'Software'],
            ['Insurance premium', 'expense', '1200.00', 'quarterly', 'Professional fees'],
        ] as [$name, $type, $amount, $freq, $category]) {
            $rec = new RecurringTransaction;
            $rec->fill([
                'name' => $name, 'type' => $type, 'financial_account_id' => $bank->id, 'amount' => $amount, 'frequency' => $freq,
                'category_id' => $cat($category, $type), 'start_date' => $thisMonth->addMonthNoOverflow()->toDateString(),
            ]);
            $rec->forceFill(['created_by' => $owner->id, 'status' => 'active']);
            $recurring->initialise($rec);
            $rec->save();
        }

        Auth::forgetUser();
        $this->command?->info('Demo workspace ready: demo@flowcash.app / Password123');
    }

    private function user(string $name, string $email): User
    {
        $user = User::query()->create(['name' => $name, 'email' => $email, 'password' => 'Password123']);
        $user->forceFill(['email_verified_at' => now()])->save();

        return $user;
    }

    private function account(string $name, string $type, string $opening, CarbonImmutable $date, ?string $bank, string $color): FinancialAccount
    {
        $a = new FinancialAccount;
        $a->fill(['name' => $name, 'type' => $type, 'currency' => 'USD', 'bank_name' => $bank, 'color' => $color, 'is_active' => true]);
        $a->forceFill(['opening_balance' => $opening, 'current_balance' => $opening, 'opening_date' => $date->toDateString()])->save();

        return $a;
    }
}
