import { lazy, Suspense, type ReactNode } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { FullScreenLoader, PageLoader } from '@/components/ui'
import { PublicLayout } from '@/components/layout/PublicLayout'
import { AppLayout } from '@/components/layout/AppLayout'
import { AdminLayout } from '@/components/layout/AdminLayout'
import { GuestOnly, RequireAuth, RequireCompany, RequirePermission, RequireSuperAdmin } from '@/routes/guards'

// Public
const HomePage = lazy(() => import('@/features/public/HomePage'))
const PricingPage = lazy(() => import('@/features/public/PricingPage'))
const FeaturesPage = lazy(() => import('@/features/public/InfoPages').then((m) => ({ default: m.FeaturesPage })))
const AboutPage = lazy(() => import('@/features/public/InfoPages').then((m) => ({ default: m.AboutPage })))
const FaqPage = lazy(() => import('@/features/public/InfoPages').then((m) => ({ default: m.FaqPage })))
const ContactPage = lazy(() => import('@/features/public/InfoPages').then((m) => ({ default: m.ContactPage })))
const NotFoundPage = lazy(() => import('@/features/public/NotFoundPage'))

// Auth
const LoginPage = lazy(() => import('@/features/auth/LoginPage'))
const RegisterPage = lazy(() => import('@/features/auth/RegisterPage'))
const ForgotPasswordPage = lazy(() => import('@/features/auth/PasswordPages').then((m) => ({ default: m.ForgotPasswordPage })))
const ResetPasswordPage = lazy(() => import('@/features/auth/PasswordPages').then((m) => ({ default: m.ResetPasswordPage })))
const VerifyEmailPage = lazy(() => import('@/features/auth/PasswordPages').then((m) => ({ default: m.VerifyEmailPage })))
const AcceptInvitationPage = lazy(() => import('@/features/auth/AcceptInvitationPage'))
const CreateCompanyPage = lazy(() => import('@/features/auth/CreateCompanyPage'))

// Business dashboard
const DashboardPage = lazy(() => import('@/features/dashboard/DashboardPage'))
const AnalyticsPage = lazy(() => import('@/features/analytics/AnalyticsPage'))
const AccountsPage = lazy(() => import('@/features/accounts/AccountsPage'))
const AccountDetailPage = lazy(() => import('@/features/accounts/AccountDetailPage'))
const TransactionsPage = lazy(() => import('@/features/transactions/TransactionsPage'))
const TransactionDetailPage = lazy(() => import('@/features/transactions/TransactionDetailPage'))
const CashFlowPage = lazy(() => import('@/features/cashflow/CashFlowPage'))
const CustomersPage = lazy(() => import('@/features/customers/CustomersPage'))
const CustomerDetailPage = lazy(() => import('@/features/customers/CustomerDetailPage'))
const SuppliersPage = lazy(() => import('@/features/suppliers/SuppliersPage'))
const SupplierDetailPage = lazy(() => import('@/features/suppliers/SupplierDetailPage'))
const InvoicesPage = lazy(() => import('@/features/invoices/InvoicesPage'))
const InvoiceEditorPage = lazy(() => import('@/features/invoices/InvoiceEditorPage'))
const InvoiceDetailPage = lazy(() => import('@/features/invoices/InvoiceDetailPage'))
const ExpensesPage = lazy(() => import('@/features/expenses/ExpensesPage'))
const PaymentsPage = lazy(() => import('@/features/payments/PaymentsPage'))
const StatementWorkspacePage = lazy(() => import('@/features/reconciliation/StatementPages'))
const AccountingOverviewPage = lazy(() => import('@/features/accounting/AccountingPages').then((m) => ({ default: m.AccountingOverviewPage })))
const ChartOfAccountsPage = lazy(() => import('@/features/accounting/AccountingPages').then((m) => ({ default: m.ChartOfAccountsPage })))
const StatementsPage = lazy(() => import('@/features/accounting/AccountingPages').then((m) => ({ default: m.StatementsPage })))
const GeneralLedgerPage = lazy(() => import('@/features/accounting/AccountingPages').then((m) => ({ default: m.GeneralLedgerPage })))
const PeriodsPage = lazy(() => import('@/features/accounting/AccountingPages').then((m) => ({ default: m.PeriodsPage })))
const JournalsPage = lazy(() => import('@/features/accounting/JournalPages').then((m) => ({ default: m.JournalsPage })))
const JournalEditorPage = lazy(() => import('@/features/accounting/JournalPages').then((m) => ({ default: m.JournalEditorPage })))
const JournalDetailPage = lazy(() => import('@/features/accounting/JournalPages').then((m) => ({ default: m.JournalDetailPage })))
const ExpenseFormPage = lazy(() => import('@/features/expenses/ExpenseFormPage'))
const ExpenseDetailPage = lazy(() => import('@/features/expenses/ExpenseDetailPage'))
const BudgetsPage = lazy(() => import('@/features/budgets/BudgetsPage'))
const BudgetDetailPage = lazy(() => import('@/features/budgets/BudgetDetailPage'))
const RecurringPage = lazy(() => import('@/features/recurring/RecurringPage'))
const RecurringDetailPage = lazy(() => import('@/features/recurring/RecurringDetailPage'))
const ReportsPage = lazy(() => import('@/features/reports/ReportsPage'))
const NotificationsPage = lazy(() => import('@/features/notifications/NotificationsPage'))
const SettingsPage = lazy(() => import('@/features/settings/SettingsPage'))
const SupportListPage = lazy(() => import('@/features/support/SupportPages').then((m) => ({ default: m.SupportListPage })))
const SupportDetailPage = lazy(() => import('@/features/support/SupportPages').then((m) => ({ default: m.SupportDetailPage })))

// Platform administration
const AdminOverviewPage = lazy(() => import('@/features/admin/AdminOverviewPage'))
const AdminRevenuePage = lazy(() => import('@/features/admin/AdminRevenuePage'))
const AdminCompaniesPage = lazy(() => import('@/features/admin/AdminCompaniesPage'))
const AdminCompanyDetailPage = lazy(() => import('@/features/admin/AdminCompanyDetailPage'))
const AdminUsersPage = lazy(() => import('@/features/admin/AdminUsersPage'))
const AdminSubscriptionsPage = lazy(() => import('@/features/admin/AdminSubscriptionsPage'))
const AdminPlansPage = lazy(() => import('@/features/admin/AdminPlansPage'))
const AdminSupportPage = lazy(() => import('@/features/admin/AdminSupportPage'))
const AdminSupportDetailPage = lazy(() => import('@/features/admin/AdminSupportDetailPage'))
const AdminMessagesPage = lazy(() => import('@/features/admin/AdminMessagesPage'))
const AdminActivityPage = lazy(() => import('@/features/admin/AdminActivityPage'))
const AdminSettingsPage = lazy(() => import('@/features/admin/AdminSettingsPage'))

const P = ({ perm, children }: { perm: string | string[]; children: ReactNode }) => <RequirePermission perm={perm}>{children}</RequirePermission>

export default function App() {
  return (
    <Suspense fallback={<FullScreenLoader />}>
      <Routes>
        {/* Public website */}
        <Route element={<PublicLayout />}>
          <Route index element={<HomePage />} />
          <Route path="features" element={<FeaturesPage />} />
          <Route path="pricing" element={<PricingPage />} />
          <Route path="about" element={<AboutPage />} />
          <Route path="faq" element={<FaqPage />} />
          <Route path="contact" element={<ContactPage />} />
        </Route>

        {/* Authentication */}
        <Route element={<GuestOnly />}>
          <Route path="login" element={<LoginPage />} />
          <Route path="register" element={<RegisterPage />} />
          <Route path="forgot-password" element={<ForgotPasswordPage />} />
        </Route>
        <Route path="reset-password" element={<ResetPasswordPage />} />
        <Route path="verify-email" element={<VerifyEmailPage />} />
        <Route path="accept-invitation" element={<AcceptInvitationPage />} />

        <Route element={<RequireAuth />}>
          <Route path="onboarding/company" element={<CreateCompanyPage />} />

          {/* Business workspace */}
          <Route element={<RequireCompany />}>
            <Route path="app" element={<AppLayout />}>
              <Route index element={<Suspense fallback={<PageLoader />}><DashboardPage /></Suspense>} />
              <Route path="analytics" element={<P perm="reports.view"><AnalyticsPage /></P>} />
              <Route path="accounts" element={<P perm="accounts.view"><AccountsPage /></P>} />
              <Route path="accounts/:id" element={<P perm="accounts.view"><AccountDetailPage /></P>} />
              <Route path="transactions" element={<P perm="transactions.view"><TransactionsPage /></P>} />
              <Route path="transactions/:id" element={<P perm="transactions.view"><TransactionDetailPage /></P>} />
              <Route path="cash-flow" element={<P perm="reports.view"><CashFlowPage /></P>} />
              <Route path="customers" element={<P perm="customers.view"><CustomersPage /></P>} />
              <Route path="customers/:id" element={<P perm="customers.view"><CustomerDetailPage /></P>} />
              <Route path="suppliers" element={<P perm="suppliers.view"><SuppliersPage /></P>} />
              <Route path="suppliers/:id" element={<P perm="suppliers.view"><SupplierDetailPage /></P>} />
              <Route path="invoices" element={<P perm="invoices.view"><InvoicesPage /></P>} />
              <Route path="invoices/new" element={<P perm="invoices.manage"><InvoiceEditorPage /></P>} />
              <Route path="invoices/:id" element={<P perm="invoices.view"><InvoiceDetailPage /></P>} />
              <Route path="invoices/:id/edit" element={<P perm="invoices.manage"><InvoiceEditorPage /></P>} />
              <Route path="payments" element={<P perm={['transactions.view', 'expenses.process', 'expenses.view_all', 'expenses.approve']}><PaymentsPage /></P>} />
              <Route path="statements/:id" element={<P perm="accounts.view"><StatementWorkspacePage /></P>} />
              <Route path="accounting" element={<P perm={['accounting.view', 'accounting.setup']}><AccountingOverviewPage /></P>} />
              <Route path="accounting/accounts" element={<P perm="accounting.view"><ChartOfAccountsPage /></P>} />
              <Route path="accounting/journals" element={<P perm="accounting.view"><JournalsPage /></P>} />
              <Route path="accounting/journals/new" element={<P perm="accounting.manage"><JournalEditorPage /></P>} />
              <Route path="accounting/journals/:id" element={<P perm="accounting.view"><JournalDetailPage /></P>} />
              <Route path="accounting/journals/:id/edit" element={<P perm="accounting.manage"><JournalEditorPage /></P>} />
              <Route path="accounting/statements" element={<P perm="accounting.view"><StatementsPage /></P>} />
              <Route path="accounting/ledger/:id" element={<P perm="accounting.view"><GeneralLedgerPage /></P>} />
              <Route path="accounting/periods" element={<P perm="accounting.view"><PeriodsPage /></P>} />
              <Route path="expenses" element={<ExpensesPage />} />
              <Route path="expenses/new" element={<P perm="expenses.submit"><ExpenseFormPage /></P>} />
              <Route path="expenses/:id" element={<ExpenseDetailPage />} />
              <Route path="expenses/:id/edit" element={<P perm="expenses.submit"><ExpenseFormPage /></P>} />
              <Route path="budgets" element={<P perm="budgets.view"><BudgetsPage /></P>} />
              <Route path="budgets/:id" element={<P perm="budgets.view"><BudgetDetailPage /></P>} />
              <Route path="recurring" element={<P perm={['recurring.manage', 'transactions.view']}><RecurringPage /></P>} />
              <Route path="recurring/:id" element={<P perm={['recurring.manage', 'transactions.view']}><RecurringDetailPage /></P>} />
              <Route path="reports" element={<P perm="reports.view"><ReportsPage /></P>} />
              <Route path="reports/:type" element={<P perm="reports.view"><ReportsPage /></P>} />
              <Route path="notifications" element={<NotificationsPage />} />
              <Route path="support" element={<SupportListPage />} />
              <Route path="support/:id" element={<SupportDetailPage />} />
              <Route path="settings" element={<Navigate to="/app/settings/profile" replace />} />
              <Route path="settings/:tab" element={<SettingsPage />} />
              <Route path="*" element={<Navigate to="/app" replace />} />
            </Route>
          </Route>

          {/* Platform administration (super admins only, separate from company roles) */}
          <Route element={<RequireSuperAdmin />}>
            <Route path="admin" element={<AdminLayout />}>
              <Route index element={<AdminOverviewPage />} />
              <Route path="revenue" element={<AdminRevenuePage />} />
              <Route path="companies" element={<AdminCompaniesPage />} />
              <Route path="companies/:id" element={<AdminCompanyDetailPage />} />
              <Route path="users" element={<AdminUsersPage />} />
              <Route path="subscriptions" element={<AdminSubscriptionsPage />} />
              <Route path="plans" element={<AdminPlansPage />} />
              <Route path="support" element={<AdminSupportPage />} />
              <Route path="support/:id" element={<AdminSupportDetailPage />} />
              <Route path="messages" element={<AdminMessagesPage />} />
              <Route path="activity" element={<AdminActivityPage />} />
              <Route path="settings" element={<AdminSettingsPage />} />
            </Route>
          </Route>
        </Route>

        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </Suspense>
  )
}
