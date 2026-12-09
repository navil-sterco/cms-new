<?php

namespace Database\Seeders;

use App\Models\User;
use App\Services\ModulePermissionService;
use Illuminate\Database\Seeder;
use Spatie\Permission\Models\Permission;
use Spatie\Permission\Models\Role;
use Spatie\Permission\PermissionRegistrar;

class MenuPermissionsSeeder extends Seeder
{
    public function run(): void
    {

        $role = Role::firstOrCreate([
            'name' => 'Super Admin',
            'guard_name' => 'web',
        ]);

        $user = User::findOrFail(1);
        $user->assignRole($role);

        $permissions = [
            'view-page',
            'create-page',
            'edit-page',
            'delete-page',
            'view-page-section',
            'create-page-section',
            'edit-page-section',
            'delete-page-section',
            'view-tab',
            'create-tab',
            'edit-tab',
            'delete-tab',
            'view-gallery',
            'create-gallery',
            'edit-gallery',
            'delete-gallery',
            'view-menu',
            'create-menu',
            'edit-menu',
            'delete-menu',
            'view-contact',
            'create-contact',
            'edit-contact',
            'delete-contact',
            'view-project-enquiry',
            'delete-project-enquiry',
            'view-program-form',
            'create-program-form',
            'edit-program-form',
            'delete-program-form',
            'view-support',
            'create-support',
            'edit-support',
            'delete-support',
            'view-user',
            'create-user',
            'edit-user',
            'delete-user',
            'view-roles',
            'create-roles',
            'edit-roles',
            'delete-roles',
            'view-permission',
            'create-permission',
            'edit-permission',
            'delete-permission',
            'view-seo',
            'create-seo',
            'edit-seo',
            'delete-seo',
            'view-redirection',
            'create-redirection',
            'edit-redirection',
            'delete-redirection',
            'view-section',
            'create-section',
            'delete-section',
            ...ModulePermissionService::GLOBAL_PERMISSIONS,
        ];

        foreach ($permissions as $name) {
            Permission::firstOrCreate(['name' => $name, 'guard_name' => 'web']);
        }

        // Per-module entry permissions for modules that already exist.
        app(ModulePermissionService::class)->syncAllModules();

        // Super Admin gets every permission.
        $role->syncPermissions(Permission::where('guard_name', 'web')->get());

        app(PermissionRegistrar::class)->forgetCachedPermissions();
    }
}
