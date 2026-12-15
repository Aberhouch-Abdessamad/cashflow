<?php

namespace App\Console\Commands;

use App\Services\RoleService;
use Illuminate\Console\Command;

class SyncPermissions extends Command
{
    protected $signature = 'flowcash:sync-permissions';

    protected $description = 'Create/update company roles and permissions from config/flowcash.php.';

    public function handle(RoleService $roles): int
    {
        $roles->sync();
        $this->info('Roles and permissions synchronised.');

        return self::SUCCESS;
    }
}
