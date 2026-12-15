<?php

namespace App\Console\Commands;

use App\Models\User;
use Illuminate\Console\Command;
use Illuminate\Support\Str;

class CreateSuperAdmin extends Command
{
    protected $signature = 'flowcash:create-admin {email} {--name=Platform Admin} {--password=}';

    protected $description = 'Create or promote a platform super administrator.';

    public function handle(): int
    {
        $password = $this->option('password') ?: Str::password(16);
        $user = User::query()->firstOrNew(['email' => strtolower($this->argument('email'))]);
        if (! $user->exists) {
            $user->fill(['name' => $this->option('name'), 'password' => $password]);
        }
        $user->forceFill(['is_super_admin' => true, 'is_active' => true, 'email_verified_at' => $user->email_verified_at ?? now()])->save();

        $this->info("Super admin ready: {$user->email}");
        if (! $this->option('password') && $user->wasRecentlyCreated) {
            $this->warn("Generated password: {$password}");
        }

        return self::SUCCESS;
    }
}
