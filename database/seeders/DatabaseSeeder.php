<?php

namespace Database\Seeders;

use App\Models\Category;
use App\Models\Role;
use Illuminate\Database\Seeder;

class DatabaseSeeder extends Seeder
{
    public function run(): void
    {
        foreach ([
            ['name' => 'Administrator', 'description' => 'Manages the entire system'],
            ['name' => 'Farmer/Supplier', 'description' => 'Manages agricultural products and stock availability'],
            ['name' => 'Distributor', 'description' => 'Manages distribution and delivery activities'],
            ['name' => 'Buyer', 'description' => 'Browses the marketplace and places orders'],
        ] as $role) {
            Role::updateOrCreate(['name' => $role['name']], ['description' => $role['description']]);
        }

        foreach ([
            ['name' => 'Rice and Grains', 'description' => 'Rice, corn, beans and other grains'],
            ['name' => 'Vegetables', 'description' => 'Fresh vegetables'],
            ['name' => 'Fruits', 'description' => 'Fresh fruits'],
            ['name' => 'Root Crops', 'description' => 'Sweet potato, cassava, potatoes and similar'],
            ['name' => 'Poultry and Livestock', 'description' => 'Eggs, poultry, meat and dairy'],
        ] as $category) {
            Category::updateOrCreate(['name' => $category['name']], ['description' => $category['description']]);
        }
    }
}
