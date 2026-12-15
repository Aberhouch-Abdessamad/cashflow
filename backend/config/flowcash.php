<?php

return [
    'frontend_url' => rtrim((string) env('FRONTEND_URL', 'http://localhost:5173'), '/'),

    'trial_days' => (int) env('FLOWCASH_TRIAL_DAYS', 14),
    'default_plan' => env('FLOWCASH_DEFAULT_PLAN', 'starter'),

    'uploads' => [
        'disk' => env('FLOWCASH_UPLOADS_DISK', 'local'),
        'max_kb' => 10240,
        'mimes' => ['pdf', 'jpg', 'jpeg', 'png', 'webp', 'heic', 'csv', 'xlsx', 'docx'],
    ],

    'super_admin' => [
        'email' => env('FLOWCASH_SUPER_ADMIN_EMAIL', 'admin@flowcash.app'),
        'password' => env('FLOWCASH_SUPER_ADMIN_PASSWORD'),
    ],

    'currencies' => ['USD', 'EUR', 'GBP', 'MAD', 'CAD', 'AUD', 'CHF', 'JPY', 'AED', 'SAR', 'XOF', 'NGN', 'ZAR', 'KES', 'EGP', 'INR'],

    // Company-level roles (scoped to a company via spatie "teams").
    'roles' => [
        'owner' => 'Owner',
        'admin' => 'Administrator',
        'accountant' => 'Accountant',
        'manager' => 'Manager',
        'employee' => 'Employee',
        'viewer' => 'Viewer',
    ],

    /*
    | Bank-feed providers (key => class implementing App\Services\Reconciliation\BankFeedProvider).
    | None ship with FLOWCASH; statements are imported from CSV until one is added.
    */
    'bank_feeds' => [],

    'permissions' => [
        'company.manage' => 'Manage company profile & settings',
        'members.view' => 'View team members',
        'members.manage' => 'Invite and manage team members',
        'accounts.view' => 'View financial accounts',
        'accounts.manage' => 'Create and edit financial accounts',
        'accounts.reconcile' => 'Reconcile accounts',
        'transactions.view' => 'View transactions',
        'transactions.create' => 'Record income & expenses',
        'transactions.reverse' => 'Reverse and adjust transactions',
        'transfers.create' => 'Transfer between accounts',
        'categories.manage' => 'Manage categories',
        'customers.view' => 'View customers',
        'customers.manage' => 'Manage customers',
        'suppliers.view' => 'View suppliers',
        'suppliers.manage' => 'Manage suppliers',
        'invoices.view' => 'View invoices',
        'invoices.manage' => 'Create and edit invoices',
        'invoices.send' => 'Send invoices',
        'payments.record' => 'Record invoice payments',
        'expenses.submit' => 'Submit expense requests',
        'expenses.view_all' => 'View all expense requests',
        'expenses.approve' => 'Approve or reject expenses',
        'expenses.process' => 'Process (pay) approved expenses',
        'budgets.view' => 'View budgets',
        'budgets.manage' => 'Manage budgets',
        'recurring.manage' => 'Manage recurring transactions',
        'reports.view' => 'View reports & analytics',
        'reports.export' => 'Export reports',
        'audit.view' => 'View audit logs',
        'support.manage' => 'Open support requests',
        'accounting.view' => 'View chart of accounts, journals and financial statements',
        'accounting.manage' => 'Create and edit draft journal entries',
        'accounting.post' => 'Post and reverse journal entries',
        'accounting.close_periods' => 'Close accounting periods',
        'accounting.reopen_periods' => 'Reopen closed accounting periods',
        'accounting.setup' => 'Turn on accounting and edit the chart of accounts',
    ],

    'role_permissions' => [
        'owner' => ['*'],
        'admin' => ['*'],
        'accountant' => [
            'members.view', 'accounts.view', 'accounts.manage', 'accounts.reconcile',
            'transactions.view', 'transactions.create', 'transactions.reverse', 'transfers.create',
            'categories.manage', 'customers.view', 'customers.manage', 'suppliers.view', 'suppliers.manage',
            'invoices.view', 'invoices.manage', 'invoices.send', 'payments.record',
            'expenses.submit', 'expenses.view_all', 'expenses.process',
            'budgets.view', 'recurring.manage', 'reports.view', 'reports.export', 'audit.view', 'support.manage',
            'accounting.view', 'accounting.manage', 'accounting.post', 'accounting.close_periods',
        ],
        'manager' => [
            'members.view', 'accounts.view', 'transactions.view', 'customers.view', 'suppliers.view',
            'invoices.view', 'expenses.submit', 'expenses.view_all', 'expenses.approve',
            'budgets.view', 'budgets.manage', 'reports.view', 'reports.export', 'support.manage',
            'accounting.view',
        ],
        'employee' => ['expenses.submit', 'customers.view', 'suppliers.view', 'support.manage'],
        'viewer' => [
            'accounts.view', 'transactions.view', 'customers.view', 'suppliers.view',
            'invoices.view', 'budgets.view', 'reports.view', 'accounting.view',
        ],
    ],
];
