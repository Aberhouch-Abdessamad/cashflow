<?php

namespace App\Http\Resources;

use App\Models\Expense;
use App\Models\FinancialAccount;
use App\Models\Transaction;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** @mixin \App\Models\JournalEntry */
class JournalEntryResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'uuid' => $this->uuid,
            'number' => $this->number,
            'date' => $this->date?->toDateString(),
            'currency' => $this->currency,
            'status' => $this->status,
            'origin' => $this->origin,
            'memo' => $this->memo,
            'reference' => $this->reference,
            'total' => (string) $this->total,
            'source' => $this->sourceLink(),
            'reversal_of' => $this->whenLoaded('reversalOf', fn () => $this->reversalOf ? ['id' => $this->reversalOf->id, 'number' => $this->reversalOf->number] : null),
            'reversed_by' => $this->whenLoaded('reversedBy', fn () => $this->reversedBy ? ['id' => $this->reversedBy->id, 'number' => $this->reversedBy->number] : null),
            'reversal_reason' => $this->reversal_reason,
            'posted_at' => $this->posted_at?->toIso8601String(),
            'posted_by' => $this->whenLoaded('poster', fn () => $this->poster?->name),
            'created_by' => $this->whenLoaded('creator', fn () => $this->creator?->name),
            'voided_at' => $this->voided_at?->toIso8601String(),
            'lines' => $this->whenLoaded('lines', fn () => $this->lines->map(fn ($l) => [
                'id' => $l->id,
                'line_no' => $l->line_no,
                'ledger_account_id' => $l->ledger_account_id,
                'account' => $l->relationLoaded('account') && $l->account ? ['id' => $l->account->id, 'code' => $l->account->code, 'name' => $l->account->name, 'type' => $l->account->type] : null,
                'debit' => (string) $l->debit,
                'credit' => (string) $l->credit,
                'description' => $l->description,
                'department_id' => $l->department_id,
            ])->values()),
            'created_at' => $this->created_at?->toIso8601String(),
        ];
    }

    /** Link back to the operational record that produced this entry (for drill-down). */
    private function sourceLink(): ?array
    {
        if (! $this->source_type || ! $this->source_id) {
            return null;
        }

        return match ($this->source_type) {
            (new Transaction)->getMorphClass() => ['type' => 'transaction', 'id' => $this->source_id],
            (new FinancialAccount)->getMorphClass() => ['type' => 'account', 'id' => $this->source_id],
            (new Expense)->getMorphClass() => ['type' => 'expense', 'id' => $this->source_id],
            default => null,
        };
    }
}
