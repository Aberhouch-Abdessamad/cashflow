<?php

namespace App\Policies;

use App\Models\Expense;
use App\Models\User;

/**
 * Record-level rules on top of permissions. Tenant isolation is enforced by the
 * BelongsToCompany global scope before a policy is ever reached.
 */
class ExpensePolicy
{
    public function view(User $user, Expense $expense): bool
    {
        return $expense->requested_by === $user->id
            || $user->can('expenses.view_all')
            || $user->can('expenses.approve')
            || $user->can('expenses.process');
    }

    public function update(User $user, Expense $expense): bool
    {
        return $expense->status === Expense::PENDING && $expense->requested_by === $user->id;
    }

    public function approve(User $user, Expense $expense): bool
    {
        return in_array($expense->status, [Expense::PENDING, Expense::APPROVED], true)
            && $user->can('expenses.approve')
            && ($expense->requested_by !== $user->id || current_company()?->owner_id === $user->id);
    }

    public function process(User $user, Expense $expense): bool
    {
        return $expense->status === Expense::APPROVED && $user->can('expenses.process');
    }

    public function cancel(User $user, Expense $expense): bool
    {
        return $expense->status === Expense::PENDING && $expense->requested_by === $user->id;
    }
}
