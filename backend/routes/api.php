<?php

use App\Http\Controllers\Api\V1;
use App\Http\Controllers\Api\V1\Admin;
use App\Http\Controllers\Api\V1\Auth\AuthController;
use App\Models;
use Illuminate\Support\Facades\Route;

/*
|--------------------------------------------------------------------------
| FLOWCASH REST API — /api/v1
|--------------------------------------------------------------------------
| Company-scoped routes require the X-Company-Id header (company UUID).
| Tenant resolution runs before route-model binding (see bootstrap/app.php).
*/

Route::model('account', Models\FinancialAccount::class);
Route::model('recurring', Models\RecurringTransaction::class);
Route::model('ticket', Models\SupportTicket::class);
Route::model('message', Models\ContactMessage::class);
Route::model('journal', Models\JournalEntry::class);
Route::model('period', Models\AccountingPeriod::class);
Route::model('ledgerAccount', Models\LedgerAccount::class);
Route::model('statement', Models\BankStatement::class);
Route::model('line', Models\BankStatementLine::class);

Route::prefix('v1')->middleware('throttle:api')->group(function () {

    // ---------------------------------------------------------------- Public
    Route::get('plans', [V1\PublicController::class, 'plans']);
    Route::get('platform', [V1\PublicController::class, 'platform']);
    Route::post('contact', [V1\PublicController::class, 'contact'])->middleware('throttle:public-forms');

    Route::prefix('auth')->middleware('throttle:auth')->group(function () {
        Route::post('register', [AuthController::class, 'register']);
        Route::post('login', [AuthController::class, 'login']);
        Route::post('forgot-password', [AuthController::class, 'forgotPassword']);
        Route::post('reset-password', [AuthController::class, 'resetPassword']);
        Route::post('two-factor-challenge', [AuthController::class, 'twoFactorChallenge']);
        Route::get('email/verify/{id}/{hash}', [AuthController::class, 'verifyEmail'])
            ->middleware('signed')->whereNumber('id')->name('verification.verify');
    });

    Route::get('invitations/{token}', [V1\InvitationController::class, 'show'])->middleware('throttle:auth');
    Route::post('invitations/accept', [V1\InvitationController::class, 'accept'])->middleware('throttle:auth');

    Route::get('media/logos/{uuid}', [V1\CompanyController::class, 'logo']);
    Route::get('media/avatars/{id}', [V1\ProfileController::class, 'showAvatar'])->whereNumber('id');

    // ---------------------------------------------------------------- Authenticated
    Route::middleware(['auth:sanctum', 'user.active'])->group(function () {
        Route::get('auth/me', [AuthController::class, 'me']);
        Route::post('auth/logout', [AuthController::class, 'logout']);
        Route::post('auth/logout-all', [AuthController::class, 'logoutAll']);
        Route::post('auth/email/resend', [AuthController::class, 'resendVerification'])->middleware('throttle:6,1');

        Route::put('profile', [V1\ProfileController::class, 'update']);
        Route::put('profile/password', [V1\ProfileController::class, 'password']);
        Route::post('profile/avatar', [V1\ProfileController::class, 'avatar'])->middleware('throttle:uploads');
        Route::get('profile/sessions', [V1\ProfileController::class, 'sessions']);
        Route::delete('profile/sessions/{id}', [V1\ProfileController::class, 'revokeSession'])->whereNumber('id');
        Route::get('profile/two-factor', [V1\TwoFactorController::class, 'show']);
        Route::post('profile/two-factor', [V1\TwoFactorController::class, 'begin'])->middleware('throttle:6,1');
        Route::post('profile/two-factor/confirm', [V1\TwoFactorController::class, 'confirm'])->middleware('throttle:6,1');
        Route::post('profile/two-factor/disable', [V1\TwoFactorController::class, 'disable'])->middleware('throttle:6,1');
        Route::post('profile/two-factor/recovery-codes', [V1\TwoFactorController::class, 'recoveryCodes'])->middleware('throttle:6,1');

        Route::post('companies', [V1\CompanyController::class, 'store']);
        Route::post('companies/{uuid}/switch', [V1\CompanyController::class, 'switch']);

        // ------------------------------------------------------------ Platform administration
        Route::prefix('admin')->middleware('super_admin')->group(function () {
            Route::get('overview', [Admin\OverviewController::class, 'index']);
            Route::get('revenue', [Admin\OverviewController::class, 'revenue']);
            Route::get('activity', [Admin\OverviewController::class, 'activity']);

            Route::get('companies', [Admin\CompanyController::class, 'index']);
            Route::get('companies/{uuid}', [Admin\CompanyController::class, 'show']);
            Route::patch('companies/{uuid}/status', [Admin\CompanyController::class, 'updateStatus']);
            Route::put('companies/{uuid}/subscription', [Admin\SubscriptionController::class, 'update']);
            Route::post('companies/{uuid}/payments', [Admin\SubscriptionController::class, 'recordPayment']);

            Route::get('users', [Admin\UserController::class, 'index']);
            Route::get('users/{user}', [Admin\UserController::class, 'show']);
            Route::patch('users/{user}', [Admin\UserController::class, 'update']);
            Route::post('users/{user}/password-reset', [Admin\UserController::class, 'sendPasswordReset']);
            Route::post('users/{user}/revoke-sessions', [Admin\UserController::class, 'revokeSessions']);

            Route::apiResource('plans', Admin\PlanController::class)->except('show');
            Route::get('subscriptions', [Admin\SubscriptionController::class, 'index']);
            Route::get('payments', [Admin\SubscriptionController::class, 'payments']);

            Route::get('support', [Admin\SupportController::class, 'index']);
            Route::get('support/{ticket}', [Admin\SupportController::class, 'show']);
            Route::post('support/{ticket}/reply', [Admin\SupportController::class, 'reply']);
            Route::patch('support/{ticket}', [Admin\SupportController::class, 'update']);
            Route::get('contact-messages', [Admin\SupportController::class, 'contactMessages']);
            Route::post('contact-messages/{message}/handled', [Admin\SupportController::class, 'markContactHandled']);

            Route::get('settings', [Admin\SettingsController::class, 'show']);
            Route::put('settings', [Admin\SettingsController::class, 'update']);
        });

        // ------------------------------------------------------------ Tenant, reachable even when suspended
        Route::middleware('tenant')->group(function () {
            Route::get('support', [V1\SupportTicketController::class, 'index']);
            Route::post('support', [V1\SupportTicketController::class, 'store']);
            Route::get('support/{ticket}', [V1\SupportTicketController::class, 'show']);
            Route::post('support/{ticket}/reply', [V1\SupportTicketController::class, 'reply']);
        });

        // ------------------------------------------------------------ Company workspace (tenant)
        Route::middleware(['tenant', 'company.active'])->group(function () {
            Route::get('dashboard', [V1\DashboardController::class, 'index']);
            Route::get('analytics', [V1\DashboardController::class, 'analytics']);

            Route::get('company', [V1\CompanyController::class, 'show']);
            Route::put('company', [V1\CompanyController::class, 'update']);
            Route::post('company/logo', [V1\CompanyController::class, 'uploadLogo'])->middleware('throttle:uploads');

            Route::get('roles', [V1\MemberController::class, 'roles']);
            Route::get('members', [V1\MemberController::class, 'index'])->middleware('permission:members.view');
            Route::post('members/invite', [V1\MemberController::class, 'invite']);
            Route::patch('members/{userId}', [V1\MemberController::class, 'update'])->whereNumber('userId');
            Route::delete('members/{userId}', [V1\MemberController::class, 'destroy'])->whereNumber('userId');
            Route::delete('invitations/{invitation}', [V1\MemberController::class, 'revokeInvitation']);

            Route::apiResource('departments', V1\DepartmentController::class)->except('show');

            // Financial core
            Route::get('accounts', [V1\AccountController::class, 'index'])->middleware('permission:accounts.view');
            Route::post('accounts', [V1\AccountController::class, 'store']);
            Route::get('accounts/{account}', [V1\AccountController::class, 'show']);
            Route::put('accounts/{account}', [V1\AccountController::class, 'update']);
            Route::delete('accounts/{account}', [V1\AccountController::class, 'destroy']);
            Route::get('accounts/{account}/history', [V1\AccountController::class, 'history']);
            Route::post('accounts/{account}/reconcile', [V1\AccountController::class, 'reconcile']);
            Route::get('accounts/{account}/reconciliations', [V1\AccountController::class, 'reconciliations']);
            Route::post('accounts/{account}/adjust', [V1\AccountController::class, 'adjust']);

            // Statement-based reconciliation
            Route::get('accounts/{account}/statements', [V1\StatementController::class, 'index']);
            Route::post('accounts/{account}/statements', [V1\StatementController::class, 'store']);
            Route::get('statements/{statement}', [V1\StatementController::class, 'show']);
            Route::post('statements/{statement}/import/preview', [V1\StatementController::class, 'preview'])->middleware('throttle:uploads');
            Route::post('statements/{statement}/import', [V1\StatementController::class, 'import'])->middleware('throttle:uploads');
            Route::get('statements/{statement}/suggestions', [V1\StatementController::class, 'suggestions']);
            Route::get('statements/{statement}/candidates', [V1\StatementController::class, 'candidates']);
            Route::post('statements/{statement}/auto-match', [V1\StatementController::class, 'autoMatch']);
            Route::post('statements/{statement}/complete', [V1\StatementController::class, 'complete']);
            Route::post('statements/{statement}/reopen', [V1\StatementController::class, 'reopen']);
            Route::post('statement-lines/{line}/match', [V1\StatementController::class, 'match']);
            Route::post('statement-lines/{line}/unmatch', [V1\StatementController::class, 'unmatch']);
            Route::post('statement-lines/{line}/ignore', [V1\StatementController::class, 'ignore']);

            Route::apiResource('categories', V1\CategoryController::class)->except('show');

            Route::get('transactions', [V1\TransactionController::class, 'index']);
            Route::post('transactions', [V1\TransactionController::class, 'store'])->middleware('throttle:uploads');
            Route::get('transactions/{transaction}', [V1\TransactionController::class, 'show']);
            Route::post('transactions/{transaction}/reverse', [V1\TransactionController::class, 'reverse']);
            Route::post('transactions/{transaction}/attachments', [V1\TransactionController::class, 'uploadAttachment'])->middleware('throttle:uploads');

            Route::get('transfers', [V1\TransferController::class, 'index']);
            Route::post('transfers', [V1\TransferController::class, 'store']);
            Route::post('transfers/{transfer}/reverse', [V1\TransferController::class, 'reverse']);

            Route::get('attachments/{attachment}/download', [V1\AttachmentController::class, 'download']);
            Route::delete('attachments/{attachment}', [V1\AttachmentController::class, 'destroy']);

            // Business operations
            Route::get('customers/options', [V1\CustomerController::class, 'options']);
            Route::get('customers/{customer}/invoices', [V1\CustomerController::class, 'invoices']);
            Route::get('customers/{customer}/payments', [V1\CustomerController::class, 'payments']);
            Route::apiResource('customers', V1\CustomerController::class);

            Route::get('suppliers/options', [V1\SupplierController::class, 'options']);
            Route::get('suppliers/{supplier}/expenses', [V1\SupplierController::class, 'expenses']);
            Route::apiResource('suppliers', V1\SupplierController::class);

            Route::post('invoices/preview', [V1\InvoiceController::class, 'preview']);
            Route::post('invoices/{invoice}/send', [V1\InvoiceController::class, 'send']);
            Route::post('invoices/{invoice}/void', [V1\InvoiceController::class, 'void']);
            Route::post('invoices/{invoice}/duplicate', [V1\InvoiceController::class, 'duplicate']);
            Route::get('invoices/{invoice}/pdf', [V1\InvoiceController::class, 'pdf'])->middleware('throttle:exports');
            Route::get('invoices/{invoice}/payments', [V1\InvoiceController::class, 'payments']);
            Route::post('invoices/{invoice}/payments', [V1\InvoiceController::class, 'recordPayment']);
            Route::post('invoices/{invoice}/payments/{payment}/reverse', [V1\InvoiceController::class, 'reversePayment']);
            Route::apiResource('invoices', V1\InvoiceController::class);

            Route::post('expenses/{expense}/approve', [V1\ExpenseController::class, 'approve']);
            Route::post('expenses/{expense}/reject', [V1\ExpenseController::class, 'reject']);
            Route::post('expenses/{expense}/process', [V1\ExpenseController::class, 'process']);
            Route::post('expenses/{expense}/cancel', [V1\ExpenseController::class, 'cancel']);
            Route::post('expenses/{expense}/reverse-payment', [V1\ExpenseController::class, 'reversePayment']);
            Route::post('expenses/{expense}/receipts', [V1\ExpenseController::class, 'uploadReceipt'])->middleware('throttle:uploads');
            Route::apiResource('expenses', V1\ExpenseController::class)->except('destroy');

            // Financial intelligence
            Route::apiResource('budgets', V1\BudgetController::class);
            Route::post('recurring/{recurring}/pause', [V1\RecurringController::class, 'pause']);
            Route::post('recurring/{recurring}/resume', [V1\RecurringController::class, 'resume']);
            Route::post('recurring/{recurring}/run', [V1\RecurringController::class, 'runNow']);
            Route::apiResource('recurring', V1\RecurringController::class);

            Route::get('cash-flow', [V1\CashFlowController::class, 'index']);
            Route::get('cash-flow/forecast', [V1\CashFlowController::class, 'forecast']);

            Route::get('reports', [V1\ReportController::class, 'index']);
            Route::get('reports/{type}', [V1\ReportController::class, 'show']);
            Route::get('reports/{type}/export', [V1\ReportController::class, 'export'])->middleware('throttle:exports');

            // Platform / settings
            Route::get('notifications', [V1\NotificationController::class, 'index']);
            Route::get('notifications/unread-count', [V1\NotificationController::class, 'unreadCount']);
            Route::post('notifications/read-all', [V1\NotificationController::class, 'markAllRead']);
            Route::post('notifications/{id}/read', [V1\NotificationController::class, 'markRead']);
            Route::delete('notifications/{id}', [V1\NotificationController::class, 'destroy']);
            Route::get('notification-preferences', [V1\NotificationController::class, 'preferences']);
            Route::put('notification-preferences', [V1\NotificationController::class, 'updatePreferences']);

            Route::get('audit-logs', [V1\AuditLogController::class, 'index']);

            // Double-entry accounting
            Route::prefix('accounting')->group(function () {
                Route::get('status', [V1\AccountingController::class, 'status']);
                Route::post('enable', [V1\AccountingController::class, 'enable']);
                Route::get('accounts', [V1\AccountingController::class, 'accounts']);
                Route::post('accounts', [V1\AccountingController::class, 'storeAccount']);
                Route::put('accounts/{ledgerAccount}', [V1\AccountingController::class, 'updateAccount']);
                Route::get('journals', [V1\AccountingController::class, 'journals']);
                Route::post('journals', [V1\AccountingController::class, 'storeJournal']);
                Route::get('journals/{journal}', [V1\AccountingController::class, 'showJournal']);
                Route::put('journals/{journal}', [V1\AccountingController::class, 'updateJournal']);
                Route::post('journals/{journal}/post', [V1\AccountingController::class, 'postJournal']);
                Route::post('journals/{journal}/reverse', [V1\AccountingController::class, 'reverseJournal']);
                Route::post('journals/{journal}/void', [V1\AccountingController::class, 'voidJournal']);
                Route::get('periods', [V1\AccountingController::class, 'periods']);
                Route::post('periods/year', [V1\AccountingController::class, 'createYear']);
                Route::post('periods/{period}/close', [V1\AccountingController::class, 'closePeriod']);
                Route::post('periods/{period}/reopen', [V1\AccountingController::class, 'reopenPeriod']);
                Route::get('reports/trial-balance', [V1\AccountingController::class, 'trialBalance']);
                Route::get('reports/balance-sheet', [V1\AccountingController::class, 'balanceSheet']);
                Route::get('reports/profit-and-loss', [V1\AccountingController::class, 'profitAndLoss']);
                Route::get('reports/general-ledger/{ledgerAccount}', [V1\AccountingController::class, 'generalLedger']);
            });

        });
    });
});
