<?php

namespace Database\Seeders;

use App\Models\User;
use Illuminate\Database\Seeder;
use Illuminate\Support\Str;

class SuperAdminSeeder extends Seeder
{
    public function run(): void
    {
        $email = config('flowcash.super_admin.email');
        $password = config('flowcash.super_admin.password');

        if (! $email) {
            return;
        }

        $user = User::query()->firstOrNew(['email' => $email]);
        if (! $user->exists) {
            $generated = $password ?: Str::password(16);
            $user->fill(['name' => 'Platform Admin', 'password' => $generated]);
            if (! $password) {
                $this->command?->warn("Super admin {$email} created with generated password: {$generated}");
            }
        }
        $user->forceFill(['is_super_admin' => true, 'is_active' => true, 'email_verified_at' => $user->email_verified_at ?? now()])->save();
    }
}
