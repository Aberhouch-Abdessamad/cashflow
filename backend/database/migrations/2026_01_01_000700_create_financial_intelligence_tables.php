<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('budgets', function (Blueprint $table) {
            $table->id();
            $table->foreignId('company_id')->constrained()->cascadeOnDelete();
            $table->string('name');
            $table->string('period_type', 10); // monthly | yearly
            $table->date('start_date');
            $table->date('end_date');
            $table->foreignId('department_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('category_id')->nullable()->constrained()->nullOnDelete();
            $table->decimal('amount', 15, 2);
            $table->unsignedTinyInteger('alert_threshold')->default(80); // percent
            $table->boolean('hard_limit')->default(false); // block expense processing beyond limit
            $table->text('notes')->nullable();
            $table->boolean('is_active')->default(true);
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->index(['company_id', 'start_date', 'end_date']);
        });

        Schema::create('budget_alerts', function (Blueprint $table) {
            $table->id();
            $table->foreignId('budget_id')->constrained()->cascadeOnDelete();
            $table->string('level', 20); // threshold | exceeded
            $table->decimal('utilization_percent', 7, 2);
            $table->decimal('spent', 15, 2);
            $table->timestamps();
            $table->unique(['budget_id', 'level']);
        });

        Schema::create('recurring_transactions', function (Blueprint $table) {
            $table->id();
            $table->foreignId('company_id')->constrained()->cascadeOnDelete();
            $table->string('name');
            $table->string('type', 10); // income | expense
            $table->foreignId('financial_account_id')->constrained();
            $table->foreignId('category_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('customer_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('supplier_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('department_id')->nullable()->constrained()->nullOnDelete();
            $table->decimal('amount', 15, 2);
            $table->string('description')->nullable();
            $table->string('frequency', 12); // daily | weekly | monthly | quarterly | yearly
            $table->date('start_date');
            $table->date('end_date')->nullable();
            $table->unsignedInteger('max_occurrences')->nullable();
            $table->date('next_run_date')->nullable()->index();
            $table->date('last_run_date')->nullable();
            $table->unsignedInteger('occurrences_count')->default(0);
            $table->string('status', 12)->default('active'); // active | paused | completed
            $table->unsignedSmallInteger('failure_count')->default(0);
            $table->string('last_error', 500)->nullable();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->index(['status', 'next_run_date']);
        });

        Schema::create('recurring_executions', function (Blueprint $table) {
            $table->id();
            $table->foreignId('recurring_transaction_id')->constrained()->cascadeOnDelete();
            $table->foreignId('company_id')->constrained()->cascadeOnDelete();
            $table->date('scheduled_for');
            $table->string('status', 12); // success | failed
            $table->foreignId('transaction_id')->nullable()->constrained();
            $table->string('error', 500)->nullable();
            $table->unsignedSmallInteger('attempts')->default(1);
            $table->timestamp('executed_at');
            $table->timestamps();
            // Idempotency: a schedule date can only ever succeed once.
            // Explicit name: the auto-generated name (>64 chars) overflows MySQL/MariaDB's identifier limit.
            $table->unique(['recurring_transaction_id', 'scheduled_for'], 'recurring_executions_schedule_unique');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('recurring_executions');
        Schema::dropIfExists('recurring_transactions');
        Schema::dropIfExists('budget_alerts');
        Schema::dropIfExists('budgets');
    }
};

