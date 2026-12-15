<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class ContactMessage extends Model
{
    protected $fillable = ['name', 'email', 'company', 'subject', 'message'];

    protected function casts(): array
    {
        return ['handled_at' => 'datetime'];
    }
}
