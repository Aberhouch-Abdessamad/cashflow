<?php

namespace Database\Seeders;

use Illuminate\Database\Seeder;

class DatabaseSeeder extends Seeder
{
    public function run(): void
    {
        $this->call([
            RolesAndPermissionsSeeder::class,
            PlanSeeder::class,
            SuperAdminSeeder::class,
        ]);

        if (app()->environment(['local', 'development', 'staging']) || env('FLOWCASH_SEED_DEMO')) {
            $this->call(DemoSeeder::class);
        }
    }
}
