<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class BudgetAlert extends Model
{
    protected $guarded = ['*'];

    protected function casts(): array
    {
        return ['utilization_percent' => 'decimal:2', 'spent' => 'decimal:2'];
    }
}
