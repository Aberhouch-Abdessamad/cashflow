<?php

namespace App\Services\Reconciliation;

use App\Models\FinancialAccount;

/**
 * Contract for bank-feed integrations. The ledger never talks to a bank directly:
 * a provider returns normalised StatementRow objects, and StatementService imports
 * them exactly like a CSV file (duplicate detection, matching, reconciliation).
 *
 * No live provider ships with FLOWCASH. Register one in config('flowcash.bank_feeds')
 * once credentials and an agreement with the provider exist.
 */
interface BankFeedProvider
{
    /** Short identifier, e.g. "plaid" or "gocardless". */
    public function key(): string;

    /** Whether credentials are configured; unconfigured providers are reported as unavailable. */
    public function isConfigured(): bool;

    /** @return iterable<StatementRow> */
    public function fetch(FinancialAccount $account, string $from, string $to): iterable;
}
