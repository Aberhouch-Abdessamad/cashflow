/** Money values are always decimal strings from the API (e.g. "1250.00"). Never parse them for arithmetic. */
export type Money = string

export interface ApiEnvelope<T> {
  success: boolean
  message?: string
  data: T
  meta?: PaginationMeta & Record<string, unknown>
}

export interface PaginationMeta {
  current_page: number
  last_page: number
  per_page: number
  total: number
  from: number | null
  to: number | null
}

export interface Paginated<T, M = Record<string, unknown>> {
  data: T[]
  meta: PaginationMeta & M
}

export interface User {
  id: number
  name: string
  email: string
  phone: string | null
  avatar_url: string | null
  locale: string
  timezone: string
  theme: 'light' | 'dark' | 'system'
  email_verified: boolean
  is_super_admin: boolean
  two_factor_enabled?: boolean
  is_active: boolean
  last_login_at: string | null
  created_at: string
}

export type Role = 'owner' | 'admin' | 'accountant' | 'manager' | 'employee' | 'viewer'

export interface Plan {
  id: number
  name: string
  slug: string
  description: string | null
  price_monthly: Money
  price_yearly: Money
  currency: string
  max_users: number | null
  max_accounts: number | null
  max_invoices_per_month: number | null
  features: string[]
  is_active: boolean
  is_public: boolean
  is_featured: boolean
  sort_order: number
  subscriptions_count?: number
}

export interface Subscription {
  id: number
  status: 'trialing' | 'active' | 'past_due' | 'cancelled' | 'expired'
  billing_cycle: 'monthly' | 'yearly'
  amount: Money
  currency: string
  trial_ends_at: string | null
  starts_at: string | null
  ends_at: string | null
  cancelled_at: string | null
  grants_access: boolean
  notes: string | null
  plan?: Plan
  company?: { id: number; uuid: string; name: string }
  created_at: string
}

export interface Usage {
  used: number
  limit: number | null
}

export interface Company {
  id: string
  name: string
  slug: string
  email: string | null
  phone: string | null
  website: string | null
  address: string | null
  city: string | null
  country: string | null
  tax_number: string | null
  industry: string | null
  currency: string
  fiscal_year_start: number
  accounting_enabled?: boolean
  logo_url: string | null
  invoice_prefix: string
  next_invoice_number: number
  expense_prefix: string
  default_payment_terms: number
  default_tax_rate: Money
  invoice_notes: string | null
  invoice_terms: string | null
  status: 'active' | 'suspended'
  created_at: string
}

export interface CompanyContext extends Company {
  role: Role | null
  permissions: string[]
  is_owner: boolean
  subscription: Subscription | null
  usage: { users: Usage; accounts: Usage; invoices_this_month: Usage }
}

export interface CompanySummary {
  id: string
  name: string
  logo_url: string | null
  currency: string
  status: string
  role: Role | null
}

export interface Session {
  user: User
  companies: CompanySummary[]
  current_company: CompanyContext | null
  platform: { name: string; maintenance_banner: string | null }
}

export type AccountType = 'cash' | 'bank' | 'mobile_money' | 'credit_card' | 'other'

export interface FinancialAccount {
  id: number
  name: string
  type: AccountType
  currency: string
  bank_name: string | null
  account_number_masked: string | null
  color: string | null
  opening_balance: Money
  opening_date: string
  current_balance: Money
  last_reconciled_at: string | null
  last_reconciled_balance: Money | null
  is_active: boolean
  description: string | null
  transactions_count?: number
  month_inflow?: Money
  month_outflow?: Money
  integrity_ok?: boolean
  created_at: string
}

export interface Category {
  id: number
  name: string
  type: 'income' | 'expense'
  color: string | null
  parent_id: number | null
  is_active: boolean
  transactions_count?: number
}

export interface Ref {
  id: number
  name: string
}

export interface Attachment {
  id: number
  name: string
  mime_type: string
  size: number
  download_url: string
  uploaded_by?: string | null
  created_at: string
}

export type TransactionType = 'income' | 'expense' | 'transfer' | 'adjustment' | 'reversal'

export interface Transaction {
  id: number
  uuid: string
  reference: string
  type: TransactionType
  direction: 'in' | 'out'
  amount: Money
  signed_amount: Money
  tax_amount: Money
  balance_after: Money
  date: string
  description: string | null
  payment_method: string | null
  status: 'posted' | 'reversed'
  reversal_reason: string | null
  reversal_of_id: number | null
  reversed_by_id: number | null
  source_type: string | null
  source_id: number | null
  account?: { id: number; name: string; currency: string; type: AccountType }
  category?: { id: number; name: string; color: string | null } | null
  department?: Ref | null
  customer?: Ref | null
  supplier?: Ref | null
  created_by?: string | null
  attachments?: Attachment[]
  attachments_count?: number
  can_reverse: boolean
  created_at: string
}

export interface Transfer {
  id: number
  reference: string
  amount: Money
  date: string
  description: string | null
  status: 'completed' | 'reversed'
  from_account?: { id: number; name: string; currency: string }
  to_account?: { id: number; name: string; currency: string }
  created_by?: string | null
  created_at: string
}

export interface Reconciliation {
  id: number
  statement_date: string
  statement_balance: Money
  system_balance: Money
  difference: Money
  status: 'balanced' | 'adjusted' | 'discrepancy'
  notes: string | null
  reconciled_by?: string | null
  adjustment_transaction_id: number | null
  created_at: string
}

export interface Customer {
  id: number
  name: string
  email: string | null
  phone: string | null
  company_name: string | null
  tax_number: string | null
  address: string | null
  city: string | null
  country: string | null
  currency: string | null
  payment_terms: number | null
  notes: string | null
  is_active: boolean
  outstanding_balance?: Money
  invoices_count?: number
  stats?: { invoices_count: number; total_invoiced: Money; total_paid: Money; outstanding_balance: Money; overdue_balance: Money }
  created_at: string
}

export interface Supplier {
  id: number
  name: string
  email: string | null
  phone: string | null
  contact_person: string | null
  tax_number: string | null
  address: string | null
  city: string | null
  country: string | null
  bank_details: string | null
  notes: string | null
  is_active: boolean
  outstanding_liabilities?: Money
  total_paid?: Money
  expenses_count?: number
  stats?: { outstanding_liabilities: Money; pending_approval: Money; total_paid: Money; expenses_count: number }
  created_at: string
}

export type InvoiceStatus = 'draft' | 'sent' | 'partially_paid' | 'paid' | 'overdue' | 'void'

export interface InvoiceItem {
  id?: number
  description: string
  quantity: string
  unit_price: Money
  discount_rate: string
  tax_rate: string
  line_subtotal?: Money
  line_discount?: Money
  line_tax?: Money
  line_total?: Money
}

export interface InvoicePayment {
  id: number
  amount: Money
  payment_date: string
  method: string
  reference: string | null
  notes: string | null
  status: 'completed' | 'reversed'
  transaction_id: number | null
  account?: Ref
  recorded_by?: string | null
  created_at: string
}

export interface Invoice {
  id: number
  uuid: string
  number: string
  status: InvoiceStatus
  issue_date: string
  due_date: string
  days_overdue: number
  currency: string
  discount_type: 'percent' | 'fixed' | null
  discount_value: Money
  subtotal: Money
  discount_total: Money
  tax_total: Money
  total: Money
  amount_paid: Money
  balance_due: Money
  reference: string | null
  notes: string | null
  terms: string | null
  sent_at: string | null
  paid_at: string | null
  voided_at: string | null
  void_reason: string | null
  customer?: { id: number; name: string; email: string | null; company_name: string | null; address: string | null; city: string | null; country: string | null; tax_number: string | null }
  items?: InvoiceItem[]
  payments?: InvoicePayment[]
  attachments?: Attachment[]
  created_by?: string | null
  is_editable: boolean
  created_at: string
}

export type ExpenseStatus = 'pending' | 'approved' | 'rejected' | 'paid' | 'cancelled'

export interface Expense {
  id: number
  uuid: string
  reference: string
  title: string
  description: string | null
  amount: Money
  tax_amount: Money
  currency: string
  expense_date: string
  due_date: string | null
  vendor_invoice_number: string | null
  status: ExpenseStatus
  rejection_reason: string | null
  approved_at: string | null
  rejected_at: string | null
  processed_at: string | null
  transaction_id: number | null
  requester?: Ref
  supplier?: Ref | null
  category?: { id: number; name: string; color: string | null } | null
  department?: Ref | null
  approver?: string | null
  rejecter?: string | null
  processor?: string | null
  account?: Ref | null
  attachments?: Attachment[]
  attachments_count?: number
  can?: { update: boolean; approve: boolean; process: boolean; cancel: boolean } | null
  created_at: string
}

export interface BudgetSummary {
  spent: Money
  remaining: Money
  utilization_percent: string
  status: 'on_track' | 'warning' | 'exceeded'
  forecast_spend: Money
  days_elapsed: number
  days_total: number
}

export interface Budget extends BudgetSummary {
  id: number
  name: string
  period_type: 'monthly' | 'yearly'
  period: string
  start_date: string
  end_date: string
  amount: Money
  alert_threshold: number
  hard_limit: boolean
  is_active: boolean
  notes: string | null
  category: { id: number; name: string; color: string | null } | null
  department: Ref | null
  transactions?: Transaction[]
  daily_spend?: { date: string; total: Money }[]
  alerts?: { level: string; utilization_percent: string; spent: Money; created_at: string }[]
}

export type Frequency = 'daily' | 'weekly' | 'monthly' | 'quarterly' | 'yearly'

export interface RecurringTransaction {
  id: number
  name: string
  type: 'income' | 'expense'
  amount: Money
  description: string | null
  frequency: Frequency
  start_date: string
  end_date: string | null
  max_occurrences: number | null
  next_run_date: string | null
  last_run_date: string | null
  occurrences_count: number
  status: 'active' | 'paused' | 'completed'
  failure_count: number
  last_error: string | null
  financial_account_id: number
  category_id: number | null
  customer_id: number | null
  supplier_id: number | null
  department_id: number | null
  account: { id: number; name: string; currency: string } | null
  category: { id: number; name: string; color: string | null } | null
  counterparty: string | null
  upcoming?: string[]
  executions?: {
    id: number
    scheduled_for: string
    status: 'success' | 'failed'
    attempts: number
    error: string | null
    executed_at: string | null
    transaction: { id: number; reference: string } | null
  }[]
}

export interface Department {
  id: number
  name: string
  code: string | null
  is_active: boolean
  manager: Ref | null
}

export interface Member {
  id: number
  name: string
  email: string
  avatar_url: string | null
  role: Role | null
  status: 'active' | 'disabled'
  job_title: string | null
  department_id: number | null
  department: string | null
  joined_at: string | null
  is_owner: boolean
  last_login_at: string | null
}

export interface Invitation {
  id: number
  email: string
  role: Role
  expires_at: string
  expired: boolean
  created_at: string
}

export interface AppNotification {
  id: string
  type: string | null
  title: string
  body: string
  level: 'info' | 'success' | 'warning' | 'danger'
  url: string | null
  read_at: string | null
  created_at: string
}

export interface AuditLog {
  id: number
  event: string
  description: string | null
  user: { id: number; name: string; email: string } | null
  company: { id: string; name: string } | null
  subject_type: string | null
  subject_id: number | null
  old_values: Record<string, unknown> | null
  new_values: Record<string, unknown> | null
  ip_address: string | null
  user_agent: string | null
  created_at: string
}

export interface ReportTable {
  title: string
  columns: string[]
  rows: (string | number)[][]
  footer?: (string | number)[]
}

export interface Report {
  type: string
  title: string
  company: string
  currency: string
  from: string
  to: string
  generated_at: string
  summary: Record<string, string>
  tables: ReportTable[]
  monthly?: { period: string; label: string; income: Money; expenses: Money; net: Money }[]
  series?: CashFlowPoint[]
  aging?: Record<string, Money>
  items?: (BudgetSummary & { id: number; name: string; amount: Money })[]
  charts?: Record<string, { name: string; color: string | null; total: Money }[]>
  comparison?: { previous_from: string; previous_to: string; income: Money; expenses: Money; net: Money }
  note?: string
}

export interface CashFlowPoint {
  period: string
  label: string
  start: string
  end: string
  opening_balance: Money
  inflow: Money
  outflow: Money
  net: Money
  closing_balance: Money
}

export interface CashFlow {
  currency: string
  from: string
  to: string
  opening_balance: Money
  total_inflow: Money
  total_outflow: Money
  net_change: Money
  closing_balance: Money
  series: CashFlowPoint[]
  by_category: { inflow: { name: string; color: string | null; total: Money }[]; outflow: { name: string; color: string | null; total: Money }[] }
}

export interface ForecastPoint {
  period: string
  label: string
  is_forecast: true
  opening_balance: Money
  expected_receivables: Money
  expected_payables: Money
  recurring_income: Money
  recurring_expenses: Money
  projected_inflow: Money
  projected_outflow: Money
  projected_net: Money
  projected_closing_balance: Money
}

export interface Forecast {
  currency: string
  starting_balance: Money
  months: number
  series: ForecastPoint[]
  lowest_projected_balance: Money
  assumptions: string[]
}

export interface SupportTicket {
  id: number
  reference: string
  subject: string
  category: string
  priority: 'low' | 'normal' | 'high' | 'urgent'
  status: 'open' | 'in_progress' | 'waiting' | 'resolved' | 'closed'
  user: Ref | null
  company: { id: string; name: string } | null
  assignee: Ref | null
  messages_count: number | null
  last_reply_at: string | null
  resolved_at: string | null
  created_at: string
  requester_email?: string
  messages?: { id: number; body: string; is_staff: boolean; author: string | null; created_at: string }[]
  staff?: Ref[]
}

// ------------------------------------------------------------------ Accounting (double entry)
export type LedgerAccountType = 'asset' | 'liability' | 'equity' | 'revenue' | 'expense'

export interface LedgerAccount {
  id: number
  code: string
  name: string
  type: LedgerAccountType
  subtype: string | null
  parent_id: number | null
  financial_account_id: number | null
  category_id: number | null
  is_system: boolean
  is_active: boolean
  description: string | null
  balance?: Money
}

export interface JournalLine {
  id: number
  line_no: number
  ledger_account_id: number
  account: { id: number; code: string; name: string; type: LedgerAccountType } | null
  debit: Money
  credit: Money
  description: string | null
  department_id: number | null
}

export type JournalStatus = 'draft' | 'posted' | 'reversed' | 'void'

export interface JournalEntry {
  id: number
  uuid: string
  number: string
  date: string
  currency: string
  status: JournalStatus
  origin: 'manual' | 'transaction' | 'opening_balance' | 'reversal'
  memo: string | null
  reference: string | null
  total: Money
  source: { type: 'transaction' | 'account' | 'expense'; id: number } | null
  reversal_of?: { id: number; number: string } | null
  reversed_by?: { id: number; number: string } | null
  reversal_reason: string | null
  posted_at: string | null
  posted_by?: string | null
  created_by?: string | null
  voided_at: string | null
  lines?: JournalLine[]
  created_at: string
}

export interface AccountingPeriod {
  id: number
  name: string
  start_date: string
  end_date: string
  status: 'open' | 'closed'
  closed_at: string | null
  closed_by: string | null
  reopened_at: string | null
  reopened_by: string | null
  reopen_reason: string | null
}

export interface AccountingStatus {
  enabled: boolean
  enabled_at: string | null
  currency: string
  fiscal_year_start: number
  basis: 'cash'
  counts: { accounts: number; journals: number; drafts: number; closed_periods: number } | null
}
