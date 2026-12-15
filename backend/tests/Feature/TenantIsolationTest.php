<?php

namespace Tests\Feature;

use App\Models\Customer;
use App\Models\Transaction;
use App\Services\LedgerService;
use Tests\TestCase;

class TenantIsolationTest extends TestCase
{
    public function test_user_cannot_select_a_company_they_do_not_belong_to(): void
    {
        [$a, $ownerA] = $this->createCompany('Alpha');
        [$b] = $this->createCompany('Beta');

        $this->as($ownerA, $b)->getJson('/api/v1/accounts')->assertStatus(403);
    }

    public function test_records_of_another_company_resolve_to_404(): void
    {
        [$a, $ownerA] = $this->createCompany('Alpha');
        [$b, $ownerB] = $this->createCompany('Beta');

        $customerB = $this->inCompany($b, fn () => Customer::query()->create(['name' => 'Beta client', 'is_active' => true]));
        $accountB = $this->account($b, '500.00');
        $txB = $this->inCompany($b, fn () => app(LedgerService::class)->post($accountB, 'income', 'in', '10.00'));

        $this->as($ownerA, $a)->getJson("/api/v1/customers/{$customerB->id}")->assertStatus(404);
        $this->as($ownerA, $a)->getJson("/api/v1/accounts/{$accountB->id}")->assertStatus(404);
        $this->as($ownerA, $a)->getJson("/api/v1/transactions/{$txB->id}")->assertStatus(404);
        $this->as($ownerA, $a)->postJson("/api/v1/transactions/{$txB->id}/reverse", ['reason' => 'hack'])->assertStatus(404);
        $this->as($ownerA, $a)->putJson("/api/v1/customers/{$customerB->id}", ['name' => 'Pwned'])->assertStatus(404);

        $this->assertSame('Beta client', Customer::query()->withoutGlobalScopes()->find($customerB->id)->name);
    }

    public function test_listings_only_contain_own_company_data(): void
    {
        [$a, $ownerA] = $this->createCompany('Alpha');
        [$b] = $this->createCompany('Beta');
        $this->inCompany($a, fn () => Customer::query()->create(['name' => 'Alpha client', 'is_active' => true]));
        $this->inCompany($b, fn () => Customer::query()->create(['name' => 'Beta client', 'is_active' => true]));

        $names = collect($this->as($ownerA, $a)->getJson('/api/v1/customers')->assertOk()->json('data'))->pluck('name');

        $this->assertTrue($names->contains('Alpha client'));
        $this->assertFalse($names->contains('Beta client'));
    }

    public function test_cannot_post_to_another_companys_account(): void
    {
        [$a, $ownerA] = $this->createCompany('Alpha');
        [$b] = $this->createCompany('Beta');
        $accountB = $this->account($b, '500.00');

        $this->as($ownerA, $a)->postJson('/api/v1/transactions', [
            'type' => 'income', 'financial_account_id' => $accountB->id, 'amount' => '100.00', 'date' => now()->toDateString(),
        ])->assertStatus(422)->assertJsonValidationErrors('financial_account_id');

        $this->assertSame(0, Transaction::query()->withoutGlobalScopes()->where('financial_account_id', $accountB->id)->count());
    }

    public function test_company_id_cannot_be_mass_assigned(): void
    {
        [$a, $ownerA] = $this->createCompany('Alpha');
        [$b] = $this->createCompany('Beta');

        $this->as($ownerA, $a)->postJson('/api/v1/customers', ['name' => 'Sneaky', 'company_id' => $b->id])->assertCreated();

        $this->assertSame($a->id, Customer::query()->withoutGlobalScopes()->where('name', 'Sneaky')->value('company_id'));
    }
}
