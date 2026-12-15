# FLOWCASH

Multi-tenant financial management SaaS: public website, business workspace and platform administration.

| Layer     | Stack |
|-----------|-------|
| API       | Laravel 13 · PHP 8.3 · MySQL 8 · Sanctum (Bearer tokens) · Spatie Permission (teams) · Queues · Scheduler · Notifications · DomPDF · OpenSpout |
| Web app   | React 19 · TypeScript (strict) · Vite · Tailwind CSS 4 · React Router 7 · TanStack Query 5 · Axios · React Hook Form · Zod · Recharts · Lucide |
| Infra     | Redis (cache + queue) · local or S3-compatible private storage · Docker Compose (MySQL, Redis, Mailpit, PHP-FPM, nginx, queue worker, scheduler) |

```
flowcash/
├── backend/            Laravel API  (/api/v1)
├── frontend/           React SPA (public site + /app + /admin)
├── docker/             PHP-FPM image, nginx configs, MySQL init
└── docker-compose.yml
```

---

## 1. Quick start with Docker (recommended)

```bash
cp backend/.env.example backend/.env
# Docker-friendly values (the compose file also injects DB/Redis/Mail hosts):
#   DB_HOST=mysql  REDIS_HOST=redis  MAIL_MAILER=smtp MAIL_HOST=mailpit MAIL_PORT=1025
#   FLOWCASH_SUPER_ADMIN_PASSWORD=<choose a strong password>

docker compose up -d --build
docker compose exec backend php artisan key:generate
docker compose exec backend php artisan migrate --seed
docker compose exec backend php artisan storage:link   # optional (logos/avatars are served via the API anyway)
```

* Web app: http://localhost:5173
* API: http://localhost:8000/api/v1 (health: http://localhost:8000/up)
* Captured e-mails (verification, invitations, invoices): http://localhost:8025

The `local` environment seeds a demo workspace (see §6).

## 2. Manual setup (without Docker)

Requirements: PHP 8.3+ with `pdo_mysql, mbstring, intl, zip, gd, bcmath, xml, curl`, Composer 2, MySQL 8, Node 20+ (22 recommended), optionally Redis.

```bash
# API
cd backend
cp .env.example .env
composer install
php artisan key:generate
# For a quick start without Redis set: CACHE_STORE=file  QUEUE_CONNECTION=database
php artisan migrate --seed
php artisan serve                      # http://localhost:8000

# in separate terminals
php artisan queue:work                 # notifications / e-mails
php artisan schedule:work              # recurring transactions, overdue invoices, budget alerts

# Web app
cd ../frontend
cp .env.example .env                   # VITE_API_URL=http://localhost:8000/api/v1
npm install
npm run dev                            # http://localhost:5173
```

Production cron: `* * * * * cd /path/to/backend && php artisan schedule:run >> /dev/null 2>&1`

## 3. Database setup

```sql
CREATE DATABASE flowcash      CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE DATABASE flowcash_test CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;  -- for the test-suite
CREATE USER 'flowcash'@'%' IDENTIFIED BY 'secret';
GRANT ALL ON flowcash.*      TO 'flowcash'@'%';
GRANT ALL ON flowcash_test.* TO 'flowcash'@'%';
```

```bash
php artisan migrate                     # schema
php artisan db:seed                     # roles/permissions, plans, super admin (+ demo data in local)
php artisan flowcash:sync-permissions   # re-sync roles after editing config/flowcash.php
php artisan flowcash:create-admin you@example.com --password='...'
```

## 4. Environment variables

### `backend/.env`

| Variable | Purpose |
|---|---|
| `APP_KEY`, `APP_URL`, `APP_ENV`, `APP_DEBUG` | Standard Laravel. `APP_URL` must be the public API origin (used in signed verification links). |
| `FRONTEND_URL` | SPA origin(s), comma-separated. Used for CORS and links in e-mails. |
| `DB_*` | MySQL connection. |
| `CACHE_STORE`, `QUEUE_CONNECTION`, `REDIS_*` | `redis` in production; `file`/`database` for a quick local start. |
| `SANCTUM_TOKEN_EXPIRATION` | API token lifetime in minutes (default 7 days; "keep me signed in" issues 30-day tokens). |
| `MAIL_*` | SMTP settings. With `MAIL_MAILER=log` nothing is sent — invoice e-mails then fail with a clear 503 message. |
| `FLOWCASH_UPLOADS_DISK` | `local` (private disk) or `s3`. |
| `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_DEFAULT_REGION`, `AWS_BUCKET`, `AWS_ENDPOINT`, `AWS_USE_PATH_STYLE_ENDPOINT` | S3-compatible storage (AWS, MinIO, R2, Wasabi…). |
| `FLOWCASH_TRIAL_DAYS`, `FLOWCASH_DEFAULT_PLAN` | Defaults (overridable in Admin → Platform settings). |
| `FLOWCASH_SUPER_ADMIN_EMAIL`, `FLOWCASH_SUPER_ADMIN_PASSWORD` | Seeded platform administrator (a random password is printed if empty). |
| `FLOWCASH_SEED_DEMO` | Set to `true` to seed demo data outside `local`. |

### `frontend/.env`

| Variable | Purpose |
|---|---|
| `VITE_API_URL` | API base URL, e.g. `http://localhost:8000/api/v1`. |
| `VITE_API_PROXY` | Optional: proxy `/api` to this origin in `npm run dev` (then set `VITE_API_URL=/api/v1`). |

## 5. Commands

| Command | What it does |
|---|---|
| `npm run dev` / `npm run build` / `npm run typecheck` | Frontend dev server / production build / strict type check |
| `php artisan test` | Backend test-suite (needs the `flowcash_test` MySQL database) |
| `php artisan flowcash:run-recurring [--date=]` | Post due recurring transactions (idempotent; hourly via scheduler) |
| `php artisan flowcash:mark-overdue-invoices` | Flag overdue invoices and notify once (daily) |
| `php artisan flowcash:check-budgets` | Evaluate budgets and send threshold/exceeded alerts (daily) |
| `php artisan flowcash:expire-subscriptions` | Expire trials, move lapsed plans to past-due → expired (daily) |
| `php artisan flowcash:verify-balances` | Integrity check: every cached balance must equal opening + ledger (daily) |
| `php artisan flowcash:sync-permissions` | Sync roles/permissions from `config/flowcash.php` |
| `php artisan flowcash:create-admin {email}` | Create or promote a platform super administrator |

## 6. Demo data (local)

`php artisan migrate --seed` in `APP_ENV=local` creates **Atlas Digital Studio** with 7 months of history (accounts, transfers, invoices with partial payments, approved/paid expenses, budgets, recurring schedules, a reversed entry).

| Login | Role |
|---|---|
| `demo@flowcash.app` / `Password123` | Owner |
| `finance@flowcash.app` / `Password123` | Accountant |
| `manager@flowcash.app` / `Password123` | Manager (approves expenses) |
| `employee@flowcash.app` / `Password123` | Employee (submits expenses) |
| `FLOWCASH_SUPER_ADMIN_EMAIL` | Platform super admin → `/admin` |

---

## Architecture

### Backend
* **Thin controllers** (`app/Http/Controllers/Api/V1`, `.../Admin`) → **Form Requests** (`app/Http/Requests`) → **services** (`app/Services`) → **API Resources** (`app/Http/Resources`). Every response uses one envelope: `{ success, message?, data, meta? }`; errors: `{ success:false, message, errors?, code? }`.
* **Multi-tenancy**: `ResolveCurrentCompany` middleware resolves the company from the `X-Company-Id` header (UUID), checks active membership, and scopes Spatie permissions to it (`teams`, `team_foreign_key = company_id`). Company-owned models use the `BelongsToCompany` trait (global scope + forced `company_id` on create). Middleware priority is configured so tenant resolution runs **before** route-model binding — another tenant's record resolves to 404.
* **Roles** (per company): owner, admin, accountant, manager, employee, viewer — permission matrix in `config/flowcash.php`. **Platform admins** are a separate `users.is_super_admin` flag guarded by `super_admin` middleware; they see aggregate tenant usage, not tenant ledgers.
* **Policies**: `ExpensePolicy` (own vs all, segregation of duties), `InvoicePolicy` (draft-only edits, void/pay rules).

### Financial integrity
* All money is `DECIMAL(15,2)` and computed with exact decimals (`App\Support\Money` on brick/math). No floats.
* `LedgerService` is the only writer of balances: each change is an immutable `transactions` row with `balance_after`, under `SELECT … FOR UPDATE` on the account. Cash/mobile-money accounts cannot go negative.
* Posted transactions can't be edited/deleted (model guards); corrections are **reversals** or **adjustments**; `ReversalService` keeps linked invoices, expenses and transfers in sync.
* Transfers lock both accounts in id order inside one DB transaction.
* Invoice totals are computed server-side (`InvoiceCalculator`); client totals are discarded. Payments lock the invoice row and reject overpayment. Numbering is sequential and race-safe (locked company counter).
* Expense payment is idempotent: row lock + status check + `UNIQUE(expenses.transaction_id)`. Duplicate submissions are detected via a fingerprint (hard block on repeated supplier invoice numbers).
* Recurring runs are idempotent (`UNIQUE(recurring_transaction_id, scheduled_for)`), retried up to 3 times, then skipped and reported.
* Budgets and reports use actual posted entries only; forecasts are returned in separate structures.
* Audit log (`audit_logs`) records auth events, every financial change, admin actions — append-only.

### Frontend
* `src/lib/api.ts` — single Axios client (token + company headers, normalized `ApiError`, auth/tenant failure events).
* `src/context` — Auth (session, company switch, `can()`), Theme (light/dark/system), Toasts.
* `src/components/ui` — design-system primitives (Button, Input, Select, MoneyInput, Modal, ConfirmDialog, DataTable, Pagination, Tabs, Badges, Stat cards, empty/error/loading states). `src/components/charts` — themed Recharts wrappers.
* `src/features/*` — one folder per module; server state via TanStack Query; forms via React Hook Form + Zod; list filters live in the URL.
* Money is displayed from API strings without float arithmetic; invoice editor totals come from `POST /invoices/preview`.
* Permission-aware navigation, routes (`RequirePermission`) and actions.

### Main API groups (`/api/v1`)
`auth/*`, `plans`, `platform`, `contact`, `invitations/*` (public) · `profile/*`, `companies` · tenant: `dashboard`, `analytics`, `company`, `members`, `roles`, `departments`, `accounts` (+history/reconcile/adjust), `categories`, `transactions` (+reverse/attachments), `transfers`, `customers`, `suppliers`, `invoices` (+preview/send/void/duplicate/pdf/payments), `expenses` (+approve/reject/process/cancel/reverse-payment/receipts), `budgets`, `recurring` (+pause/resume/run), `cash-flow`, `cash-flow/forecast`, `reports/{type}` (+export pdf/xlsx), `notifications`, `notification-preferences`, `audit-logs`, `support` · `admin/*` (overview, revenue, activity, companies, users, plans, subscriptions, payments, support, contact-messages, settings).

## Tests

`backend/tests` — Unit: `MoneyTest`, `InvoiceCalculatorTest`, `RecurringScheduleTest`. Feature: `AuthTest`, `TenantIsolationTest`, `PermissionTest`, `TransactionTest`, `TransferTest`, `InvoiceTest`, `ExpenseWorkflowTest`, `BudgetTest`, `RecurringTransactionTest`, `ReportTest`, `ApiValidationTest`.

```bash
cd backend && php artisan test
```

## Known limitations / integration notes
* **Payments for subscriptions** are recorded manually by platform admins (no card gateway is wired in). Upgrades are requested through Support.
* **E-mail** needs real `MAIL_*` credentials in production; until then verification/invitation/invoice e-mails are only logged (or captured by Mailpit in Docker).
* **S3 storage** needs `AWS_*` credentials; the local private disk works out of the box.
* **Multi-currency**: each company has one base currency; accounts in other currencies are tracked but reports and transfers use same-currency accounts only (no FX conversion).
* **Testimonials** on the public site are placeholders and are labeled as such — replace them in `frontend/src/content/site.ts` with real customer quotes.
* Dependency versions were chosen for Laravel 13 / React 19; if Composer reports a constraint conflict for a third-party package, relax that package's constraint to the release that supports Laravel 13.

## Git

```bash
git init
git checkout -b feature/flowcash-platform
git add .
git commit -m "FLOWCASH: full-stack platform (API, web app, admin, tests, Docker)"
git remote add origin <your-repo-url>
git push -u origin feature/flowcash-platform
```

---

## Enhancement round — December 2026

Status labels: **implemented** = code written across database, API and UI; **not verified** = not executed in a running app.

| Feature | Status |
|---|---|
| Double-entry accounting (chart of accounts, journals, periods, trial balance, balance sheet, P&L, general ledger) | Implemented, not verified |
| Statement reconciliation (statements, CSV import with column mapping, duplicate detection, suggested/auto/manual matching, completion and reopening) | Implemented, not verified |
| Bank-feed provider adapter (interface + registry; no live provider) | Implemented, no provider configured |
| Two-factor authentication (authenticator app, recovery codes, sign-in challenge) | Implemented; TOTP algorithm checked against RFC 6238 vectors |

### New migrations
- `2026_12_15_000100_create_accounting_tables` — `ledger_accounts`, `accounting_periods`, `journal_entries`, `journal_lines`; `companies.accounting_enabled(_at)`
- `2026_12_15_000200_create_bank_statement_tables` — `bank_statements`, `bank_statement_lines`, `statement_imports`
- `2026_12_15_000300_add_two_factor_to_users` — `users.two_factor_*`

### After deploying (each needs your go-ahead)
```bash
php artisan migrate                      # adds the tables above
php artisan flowcash:sync-permissions    # adds the accounting.* permissions to roles
php artisan flowcash:verify-balances     # now also checks journals balance and match bank accounts
php artisan test --filter='Accounting|StatementReconciliation|TwoFactor|CsvStatementParser'
cd frontend && npm install               # adds qrcode (2FA setup screen)
```

### Rules worth knowing
- Accounting is off per company until an owner/admin turns it on (`Accounting` in the sidebar). Turning it on copies opening balances and every existing transaction into the journal. Entries are cash basis, base currency only.
- Posted journal entries never change. Manual entries are corrected by reversing them; entries created from transactions are corrected by reversing the transaction.
- A closed period blocks every posting dated inside it, including ordinary transactions. Periods close oldest-first and reopen newest-first; reopening needs `accounting.reopen_periods` and a reason.
- A transaction matched in a completed bank reconciliation can't be reversed until that statement is reopened.
