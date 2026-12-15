<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\BankStatement;
use App\Models\BankStatementLine;
use App\Models\FinancialAccount;
use App\Services\Reconciliation\BankFeedRegistry;
use App\Services\Reconciliation\StatementService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Validation\Rule;

/** Statement-based bank reconciliation: statements, CSV import, matching, completion. */
class StatementController extends Controller
{
    private const MAX_FILE_KB = 2048;

    public function __construct(private StatementService $statements) {}

    public function index(Request $request, FinancialAccount $account): JsonResponse
    {
        abort_unless($request->user()->can('accounts.view'), 403);
        $items = BankStatement::query()->where('financial_account_id', $account->id)->with('completer:id,name')
            ->orderByDesc('period_end')->get();

        return $this->ok($items->map(fn (BankStatement $s) => $this->present($s) + ['summary' => $this->statements->summary($s)]), meta: [
            'bank_feeds' => app(BankFeedRegistry::class)->status(),
        ]);
    }

    public function store(Request $request, FinancialAccount $account): JsonResponse
    {
        abort_unless($request->user()->can('accounts.reconcile'), 403);
        $data = $request->validate([
            'period_start' => ['required', 'date'],
            'period_end' => ['required', 'date', 'after_or_equal:period_start'],
            'opening_balance' => ['required', 'numeric', 'decimal:0,2', 'between:-9999999999999.99,9999999999999.99'],
            'closing_balance' => ['required', 'numeric', 'decimal:0,2', 'between:-9999999999999.99,9999999999999.99'],
            'notes' => ['nullable', 'string', 'max:1000'],
        ]);
        $s = $this->statements->create($account, $data, $request->user()->id);

        return $this->created($this->present($s) + ['summary' => $this->statements->summary($s)], 'Statement created. Import its lines next.');
    }

    public function show(Request $request, BankStatement $statement): JsonResponse
    {
        abort_unless($request->user()->can('accounts.view'), 403);
        $statement->load(['account:id,name,currency,type', 'completer:id,name', 'imports.creator:id,name']);
        $lines = BankStatementLine::query()->where('bank_statement_id', $statement->id)
            ->with(['transaction:id,reference,date,description,amount,direction,status', 'matcher:id,name'])
            ->orderBy('date')->orderBy('id')->get();

        return $this->ok($this->present($statement) + [
            'account' => $statement->account?->only(['id', 'name', 'currency', 'type']),
            'summary' => $this->statements->summary($statement),
            'lines' => $lines->map(fn (BankStatementLine $l) => $this->presentLine($l)),
            'imports' => $statement->imports->map(fn ($i) => [
                'id' => $i->id,
                'filename' => $i->filename,
                'rows_total' => $i->rows_total,
                'rows_imported' => $i->rows_imported,
                'rows_duplicate' => $i->rows_duplicate,
                'rows_failed' => $i->rows_failed,
                'errors' => $i->errors ?? [],
                'created_by' => $i->creator?->name,
                'created_at' => $i->created_at?->toIso8601String(),
            ]),
        ]);
    }

    public function preview(Request $request, BankStatement $statement): JsonResponse
    {
        abort_unless($request->user()->can('accounts.reconcile'), 403);
        [$file, $mapping] = $this->fileAndMapping($request, requireMapping: false);

        return $this->ok($this->statements->preview($file->get(), $mapping));
    }

    public function import(Request $request, BankStatement $statement): JsonResponse
    {
        abort_unless($request->user()->can('accounts.reconcile'), 403);
        [$file, $mapping] = $this->fileAndMapping($request, requireMapping: true);
        $import = $this->statements->importCsv($statement, $file->getClientOriginalName(), $file->get(), $mapping, $request->user()->id);

        $msg = "{$import->rows_imported} lines imported";
        if ($import->rows_duplicate) {
            $msg .= ", {$import->rows_duplicate} duplicates skipped";
        }
        if ($import->rows_failed) {
            $msg .= ", {$import->rows_failed} rows could not be read";
        }

        return $this->created(['id' => $import->id, 'rows_imported' => $import->rows_imported, 'rows_duplicate' => $import->rows_duplicate, 'rows_failed' => $import->rows_failed, 'errors' => $import->errors ?? []], $msg.'.');
    }

    public function suggestions(Request $request, BankStatement $statement): JsonResponse
    {
        abort_unless($request->user()->can('accounts.view'), 403);

        return $this->ok((object) $this->statements->suggestions($statement));
    }

    public function candidates(Request $request, BankStatement $statement): JsonResponse
    {
        abort_unless($request->user()->can('accounts.reconcile'), 403);
        $data = $request->validate(['search' => ['nullable', 'string', 'max:100'], 'amount' => ['nullable', 'numeric']]);
        $txs = $this->statements->candidates($statement, $data['search'] ?? null, isset($data['amount']) ? (string) $data['amount'] : null);

        return $this->ok($txs->map(fn ($t) => [
            'id' => $t->id,
            'reference' => $t->reference,
            'date' => $t->date->toDateString(),
            'description' => $t->description,
            'amount' => (string) $t->amount,
            'direction' => $t->direction,
        ]));
    }

    public function autoMatch(Request $request, BankStatement $statement): JsonResponse
    {
        abort_unless($request->user()->can('accounts.reconcile'), 403);
        $n = $this->statements->autoMatch($statement, $request->user()->id);

        return $this->ok(['matched' => $n], $n ? "{$n} lines matched automatically." : 'No line had a single clear match. Match the rest by hand.');
    }

    public function match(Request $request, BankStatementLine $line): JsonResponse
    {
        abort_unless($request->user()->can('accounts.reconcile'), 403);
        $data = $request->validate(['transaction_id' => ['required', 'integer']]);
        $line = $this->statements->match($line, (int) $data['transaction_id'], $request->user()->id);

        return $this->ok($this->presentLine($line->load('transaction')), 'Line matched.');
    }

    public function unmatch(Request $request, BankStatementLine $line): JsonResponse
    {
        abort_unless($request->user()->can('accounts.reconcile'), 403);

        return $this->ok($this->presentLine($this->statements->unmatch($line)), 'Match removed.');
    }

    public function ignore(Request $request, BankStatementLine $line): JsonResponse
    {
        abort_unless($request->user()->can('accounts.reconcile'), 403);
        $ignored = $request->boolean('ignored', true);

        return $this->ok($this->presentLine($this->statements->setIgnored($line, $ignored)), $ignored ? 'Line ignored.' : 'Line restored.');
    }

    public function complete(Request $request, BankStatement $statement): JsonResponse
    {
        abort_unless($request->user()->can('accounts.reconcile'), 403);
        $s = $this->statements->complete($statement, $request->user()->id);

        return $this->ok($this->present($s), 'Reconciliation completed.');
    }

    public function reopen(Request $request, BankStatement $statement): JsonResponse
    {
        abort_unless($request->user()->can('accounts.reconcile'), 403);
        $data = $request->validate(['reason' => ['required', 'string', 'min:3', 'max:250']]);
        $s = $this->statements->reopen($statement, $request->user()->id, $data['reason']);

        return $this->ok($this->present($s), 'Statement reopened.');
    }

    /** @return array{0: UploadedFile, 1: array} */
    private function fileAndMapping(Request $request, bool $requireMapping): array
    {
        $rules = [
            'file' => ['required', 'file', 'max:'.self::MAX_FILE_KB, 'mimetypes:text/csv,text/plain,application/csv,application/vnd.ms-excel,text/x-csv'],
            'mapping' => [$requireMapping ? 'required' : 'nullable', 'array'],
            'mapping.has_header' => ['sometimes', 'boolean'],
            'mapping.delimiter' => ['nullable', 'string', Rule::in([',', ';', '|', 'tab'])],
            'mapping.decimal' => ['nullable', Rule::in(['.', ','])],
            'mapping.date_format' => ['nullable', 'string', 'max:20'],
            'mapping.invert' => ['sometimes', 'boolean'],
        ];
        foreach (['date', 'amount', 'debit', 'credit', 'description', 'reference'] as $k) {
            $rules["mapping.{$k}"] = ['nullable', 'integer', 'min:0', 'max:100'];
        }
        if ($requireMapping) {
            $rules['mapping.date'] = ['required', 'integer', 'min:0', 'max:100'];
            $rules['mapping.amount'] = ['nullable', 'required_without_all:mapping.debit,mapping.credit', 'integer', 'min:0', 'max:100'];
        }
        $data = $request->validate($rules, [
            'file.mimetypes' => 'Upload a CSV file exported from your bank.',
            'mapping.amount.required_without_all' => 'Choose the amount column, or the debit and credit columns.',
        ]);

        $mapping = $data['mapping'] ?? [];
        if (($mapping['delimiter'] ?? null) === 'tab') {
            $mapping['delimiter'] = "\t";
        }
        foreach (['has_header', 'invert'] as $b) {
            if (array_key_exists($b, $mapping)) {
                $mapping[$b] = filter_var($mapping[$b], FILTER_VALIDATE_BOOLEAN);
            }
        }
        foreach (['date', 'amount', 'debit', 'credit', 'description', 'reference'] as $k) {
            if (isset($mapping[$k]) && $mapping[$k] !== '') {
                $mapping[$k] = (int) $mapping[$k];
            } else {
                unset($mapping[$k]);
            }
        }

        return [$request->file('file'), $mapping];
    }

    private function present(BankStatement $s): array
    {
        return [
            'id' => $s->id,
            'uuid' => $s->uuid,
            'financial_account_id' => $s->financial_account_id,
            'period_start' => $s->period_start->toDateString(),
            'period_end' => $s->period_end->toDateString(),
            'opening_balance' => (string) $s->opening_balance,
            'closing_balance' => (string) $s->closing_balance,
            'status' => $s->status,
            'source' => $s->source,
            'notes' => $s->notes,
            'completed_at' => $s->completed_at?->toIso8601String(),
            'completed_by' => $s->relationLoaded('completer') ? $s->completer?->name : null,
            'reopened_at' => $s->reopened_at?->toIso8601String(),
            'reopen_reason' => $s->reopen_reason,
        ];
    }

    private function presentLine(BankStatementLine $l): array
    {
        return [
            'id' => $l->id,
            'date' => $l->date->toDateString(),
            'description' => $l->description,
            'reference' => $l->reference,
            'amount' => (string) $l->amount,
            'status' => $l->status,
            'match_method' => $l->match_method,
            'matched_at' => $l->matched_at?->toIso8601String(),
            'matched_by' => $l->relationLoaded('matcher') ? $l->matcher?->name : null,
            'row_number' => $l->row_number,
            'transaction' => $l->relationLoaded('transaction') && $l->transaction ? [
                'id' => $l->transaction->id,
                'reference' => $l->transaction->reference,
                'date' => $l->transaction->date->toDateString(),
                'description' => $l->transaction->description,
                'amount' => (string) $l->transaction->amount,
                'direction' => $l->transaction->direction,
            ] : null,
        ];
    }
}
