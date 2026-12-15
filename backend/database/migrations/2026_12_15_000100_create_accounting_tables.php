<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Optional double-entry accounting layer.
 *
 * Operational transactions keep working exactly as before. When a company turns
 * accounting on, every ledger posting is mirrored into a balanced journal entry
 * against a chart of accounts, and manual journals, periods and statements
 * (trial balance, balance sheet, P&L, general ledger) become available.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('companies', function (Blueprint $table) {
            $table->boolean('accounting_enabled')->default(false)->after('fiscal_year_start');
            $table->timestamp('accounting_enabled_at')->nullable()->after('accounting_enabled');
        });

        Schema::create('ledger_accounts', function (Blueprint $table) {
            $table->id();
            $table->foreignId('company_id')->constrained()->cascadeOnDelete();
            $table->string('code', 20);
            $table->string('name');
            // asset | liability | equity | revenue | expense
            $table->string('type', 12);
            // bank, receivable, payable, tax, opening_balance, retained_earnings, clearing, adjustment,
            // default_revenue, default_expense; null for ordinary accounts
            $table->string('subtype', 30)->nullable();
            $table->foreignId('parent_id')->nullable()->constrained('ledger_accounts')->nullOnDelete();
            $table->foreignId('financial_account_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('category_id')->nullable()->constrained()->nullOnDelete();
            $table->boolean('is_system')->default(false);
            $table->boolean('is_active')->default(true);
            $table->string('description')->nullable();
            $table->timestamps();

            $table->unique(['company_id', 'code']);
            $table->unique(['company_id', 'financial_account_id']);
            $table->unique(['company_id', 'category_id']);
            $table->index(['company_id', 'type']);
            $table->index(['company_id', 'subtype']);
        });

        Schema::create('accounting_periods', function (Blueprint $table) {
            $table->id();
            $table->foreignId('company_id')->constrained()->cascadeOnDelete();
            $table->string('name', 40);
            $table->date('start_date');
            $table->date('end_date');
            $table->string('status', 10)->default('open'); // open | closed
            $table->timestamp('closed_at')->nullable();
            $table->foreignId('closed_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('reopened_at')->nullable();
            $table->foreignId('reopened_by')->nullable()->constrained('users')->nullOnDelete();
            $table->string('reopen_reason')->nullable();
            $table->timestamps();

            $table->unique(['company_id', 'start_date']);
            $table->index(['company_id', 'start_date', 'end_date']);
        });

        Schema::create('journal_entries', function (Blueprint $table) {
            $table->id();
            $table->uuid('uuid')->unique();
            $table->foreignId('company_id')->constrained()->cascadeOnDelete();
            $table->string('number', 32);
            $table->date('date');
            $table->char('currency', 3);
            // draft | posted | reversed | void
            $table->string('status', 10)->default('draft');
            // manual | transaction | opening_balance | reversal
            $table->string('origin', 20)->default('manual');
            $table->string('memo')->nullable();
            $table->string('reference', 64)->nullable();
            $table->decimal('total', 15, 2)->default(0);
            $table->nullableMorphs('source');
            $table->foreignId('reversal_of_id')->nullable()->constrained('journal_entries');
            $table->foreignId('reversed_by_id')->nullable()->constrained('journal_entries');
            $table->string('reversal_reason')->nullable();
            $table->timestamp('posted_at')->nullable();
            $table->foreignId('posted_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('voided_at')->nullable();
            $table->foreignId('voided_by')->nullable()->constrained('users')->nullOnDelete();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();

            $table->unique(['company_id', 'number']);
            // One journal per operational source record: makes automatic posting idempotent.
            $table->unique(['company_id', 'source_type', 'source_id']);
            $table->index(['company_id', 'status', 'date']);
            $table->index(['company_id', 'date']);
        });

        Schema::create('journal_lines', function (Blueprint $table) {
            $table->id();
            $table->foreignId('company_id')->constrained()->cascadeOnDelete();
            $table->foreignId('journal_entry_id')->constrained()->cascadeOnDelete();
            $table->foreignId('ledger_account_id')->constrained();
            $table->unsignedSmallInteger('line_no');
            $table->decimal('debit', 15, 2)->default(0);
            $table->decimal('credit', 15, 2)->default(0);
            $table->string('description')->nullable();
            $table->foreignId('department_id')->nullable()->constrained()->nullOnDelete();
            $table->timestamps();

            $table->index(['company_id', 'ledger_account_id']);
            $table->index(['journal_entry_id', 'line_no']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('journal_lines');
        Schema::dropIfExists('journal_entries');
        Schema::dropIfExists('accounting_periods');
        Schema::dropIfExists('ledger_accounts');
        Schema::table('companies', function (Blueprint $table) {
            $table->dropColumn(['accounting_enabled', 'accounting_enabled_at']);
        });
    }
};
