<?php

namespace Tests\Feature;

use Tests\TestCase;

class ApiValidationTest extends TestCase
{
    public function test_error_envelope_is_consistent(): void
    {
        [$company, $owner] = $this->createCompany();

        $this->as($owner, $company)->postJson('/api/v1/customers', [])
            ->assertStatus(422)
            ->assertJsonStructure(['success', 'message', 'errors' => ['name']])
            ->assertJsonPath('success', false);

        $this->as($owner, $company)->getJson('/api/v1/customers/999999')
            ->assertStatus(404)->assertJsonPath('success', false);
    }

    public function test_invoice_validation(): void
    {
        [$company, $owner] = $this->createCompany();

        $this->as($owner, $company)->postJson('/api/v1/invoices', [
            'issue_date' => '2026-02-10', 'due_date' => '2026-02-01', 'items' => [],
        ])->assertStatus(422)->assertJsonValidationErrors(['customer_id', 'due_date', 'items']);

        $this->as($owner, $company)->postJson('/api/v1/invoices', [
            'items' => [['description' => '', 'quantity' => '-1', 'unit_price' => '1.999', 'tax_rate' => '150']],
        ])->assertStatus(422)->assertJsonValidationErrors(['items.0.description', 'items.0.quantity', 'items.0.unit_price', 'items.0.tax_rate']);
    }

    public function test_missing_company_header_for_new_user_returns_conflict(): void
    {
        $user = \App\Models\User::factory()->create();
        $this->actingAs($user, 'sanctum')->getJson('/api/v1/dashboard')->assertStatus(409)->assertJsonPath('code', 'company_required');
    }

    public function test_upload_rejects_disallowed_file_types(): void
    {
        [$company, $owner] = $this->createCompany();
        $account = $this->account($company);
        $txId = $this->as($owner, $company)->postJson('/api/v1/transactions', [
            'type' => 'income', 'financial_account_id' => $account->id, 'amount' => '1.00', 'date' => now()->toDateString(),
        ])->json('data.id');

        $this->as($owner, $company)->post("/api/v1/transactions/{$txId}/attachments", [
            'file' => \Illuminate\Http\UploadedFile::fake()->create('evil.php', 10, 'application/x-php'),
        ], ['Accept' => 'application/json'])->assertStatus(422);
    }
}
