<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Statement-based reconciliation: statements for a period, imported statement lines,
 * matches between lines and ledger transactions, and an import log.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('bank_statements', function (Blueprint $table) {
            $table->id();
            $table->uuid('uuid')->unique();
            $table->foreignId('company_id')->constrained()->cascadeOnDelete();
            $table->foreignId('financial_account_id')->constrained();
            $table->date('period_start');
            $table->date('period_end');
            $table->decimal('opening_balance', 15, 2);
            $table->decimal('closing_balance', 15, 2);
            // in_progress | completed
            $table->string('status', 20)->default('in_progress');
            $table->string('source', 20)->default('manual'); // manual | csv | feed:<provider>
            $table->text('notes')->nullable();
            $table->timestamp('completed_at')->nullable();
            $table->foreignId('completed_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('reopened_at')->nullable();
            $table->foreignId('reopened_by')->nullable()->constrained('users')->nullOnDelete();
            $table->string('reopen_reason')->nullable();
            $table->foreignId('reconciliation_id')->nullable()->constrained('reconciliations')->nullOnDelete();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();

            $table->index(['company_id', 'financial_account_id', 'period_end']);
            $table->index(['company_id', 'status']);
        });

        Schema::create('statement_imports', function (Blueprint $table) {
            $table->id();
            $table->foreignId('company_id')->constrained()->cascadeOnDelete();
            $table->foreignId('bank_statement_id')->constrained()->cascadeOnDelete();
            $table->string('filename');
            $table->string('checksum', 64);
            $table->json('mapping');
            $table->unsignedInteger('rows_total')->default(0);
            $table->unsignedInteger('rows_imported')->default(0);
            $table->unsignedInteger('rows_duplicate')->default(0);
            $table->unsignedInteger('rows_failed')->default(0);
            $table->json('errors')->nullable();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
        });

        Schema::create('bank_statement_lines', function (Blueprint $table) {
            $table->id();
            $table->foreignId('company_id')->constrained()->cascadeOnDelete();
            $table->foreignId('bank_statement_id')->constrained()->cascadeOnDelete();
            $table->foreignId('financial_account_id')->constrained();
            $table->foreignId('statement_import_id')->nullable()->constrained()->nullOnDelete();
            $table->date('date');
            $table->string('description')->nullable();
            $table->string('reference', 100)->nullable();
            // Signed: positive = money in, negative = money out.
            $table->decimal('amount', 15, 2);
            // Hash of account + date + amount + normalised description/reference; detects re-imports.
            $table->char('fingerprint', 64);
            // unmatched | matched | ignored
            $table->string('status', 12)->default('unmatched');
            // A ledger transaction can clear at most one statement line.
            $table->foreignId('transaction_id')->nullable()->unique()->constrained('transactions');
            $table->timestamp('matched_at')->nullable();
            $table->foreignId('matched_by')->nullable()->constrained('users')->nullOnDelete();
            $table->string('match_method', 10)->nullable(); // manual | auto
            $table->unsignedInteger('row_number')->nullable();
            $table->timestamps();

            $table->index(['bank_statement_id', 'status']);
            $table->index(['financial_account_id', 'fingerprint']);
            $table->index(['company_id', 'date']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('bank_statement_lines');
        Schema::dropIfExists('statement_imports');
        Schema::dropIfExists('bank_statements');
    }
};
