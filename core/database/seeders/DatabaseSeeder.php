<?php

namespace Database\Seeders;

use Database\Seeders\UserSeeder;
use Illuminate\Database\Seeder;

class DatabaseSeeder extends Seeder
{
    /**
     * Seed the application's database.
     */
    public function run(): void
    {
        $this->call([
            MenuPermissionsSeeder::class, // roles + permissions first
            UserSeeder::class,            // then the admin user gets the role
        ]);
    }
}
