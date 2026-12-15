<?php

namespace App\Providers;

use App\Models;
use App\Support\CurrentCompany;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\Relation;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\ServiceProvider;
use Illuminate\Validation\Rules\Password;

class AppServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        // One tenant context per request / job (scoped => reset between queue jobs and Octane requests).
        $this->app->scoped(CurrentCompany::class);
    }

    public function boot(): void
    {
        JsonResource::withoutWrapping();

        Model::preventSilentlyDiscardingAttributes(false);
        Model::preventLazyLoading(false);

        Relation::enforceMorphMap([
            'user' => Models\User::class,
            'company' => Models\Company::class,
            'financial_account' => Models\FinancialAccount::class,
            'transaction' => Models\Transaction::class,
            'transfer' => Models\Transfer::class,
            'reconciliation' => Models\Reconciliation::class,
            'customer' => Models\Customer::class,
            'supplier' => Models\Supplier::class,
            'invoice' => Models\Invoice::class,
            'invoice_payment' => Models\InvoicePayment::class,
            'expense' => Models\Expense::class,
            'budget' => Models\Budget::class,
            'recurring_transaction' => Models\RecurringTransaction::class,
            'category' => Models\Category::class,
            'department' => Models\Department::class,
            'plan' => Models\Plan::class,
            'subscription' => Models\Subscription::class,
            'support_ticket' => Models\SupportTicket::class,
            'company_invitation' => Models\CompanyInvitation::class,
            'ledger_account' => Models\LedgerAccount::class,
            'accounting_period' => Models\AccountingPeriod::class,
            'journal_entry' => Models\JournalEntry::class,
            'bank_statement' => Models\BankStatement::class,
            'bank_statement_line' => Models\BankStatementLine::class,
            'statement_import' => Models\StatementImport::class,
        ]);

        Password::defaults(fn () => $this->app->isProduction()
            ? Password::min(10)->letters()->mixedCase()->numbers()->uncompromised()
            : Password::min(8)->letters()->numbers());

        RateLimiter::for('api', fn (Request $request) => Limit::perMinute(120)->by($request->user()?->id ?: $request->ip()));
        RateLimiter::for('auth', fn (Request $request) => [
            Limit::perMinute(10)->by(strtolower((string) $request->input('email')).'|'.$request->ip()),
            Limit::perMinute(30)->by($request->ip()),
        ]);
        RateLimiter::for('public-forms', fn (Request $request) => Limit::perHour(10)->by($request->ip()));
        RateLimiter::for('exports', fn (Request $request) => Limit::perMinute(10)->by($request->user()?->id ?: $request->ip()));
        RateLimiter::for('uploads', fn (Request $request) => Limit::perMinute(30)->by($request->user()?->id ?: $request->ip()));
    }
}
