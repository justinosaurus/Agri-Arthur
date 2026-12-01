<?php

namespace Tests\Feature;

use App\Models\Category;
use App\Models\Distribution;
use App\Models\Order;
use App\Models\Product;
use App\Models\Role;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

class DatabaseFoundationTest extends TestCase
{
    use RefreshDatabase;

    public function test_seeder_creates_only_the_reference_roles_and_categories(): void
    {
        $this->seed();

        $this->assertSame(4, Role::count());
        $this->assertSame(5, Category::count());
        $this->assertSame(0, User::count());
    }

    public function test_domain_relationships_and_model_casts_work(): void
    {
        $this->seed();

        $supplierRole = Role::where('name', 'Farmer/Supplier')->firstOrFail();
        $buyerRole = Role::where('name', 'Buyer')->firstOrFail();
        $distributorRole = Role::where('name', 'Distributor')->firstOrFail();
        $supplier = User::factory()->for($supplierRole)->create();
        $buyer = User::factory()->for($buyerRole)->create();
        $distributor = User::factory()->for($distributorRole)->create();
        $category = Category::firstOrFail();
        $product = Product::create([
            'supplier_id' => $supplier->id,
            'category_id' => $category->id,
            'name' => 'Test produce',
            'price' => 12.5,
            'unit' => 'kg',
            'is_available' => true,
        ]);
        $product->inventory()->create(['quantity' => 5, 'low_stock_threshold' => 2]);
        $order = Order::create([
            'reference' => 'ORD-TEST-1',
            'buyer_id' => $buyer->id,
            'supplier_id' => $supplier->id,
            'delivery_address' => 'Test address',
        ]);
        $distribution = Distribution::create([
            'reference' => 'DEL-TEST-1',
            'order_id' => $order->id,
            'distributor_id' => $distributor->id,
            'destination' => 'Test address',
        ]);

        $this->assertSame($supplier->id, $product->supplier->id);
        $this->assertTrue($product->is_available);
        $this->assertSame('12.50', $product->price);
        $this->assertSame('5.00', $product->inventory->quantity);
        $this->assertSame($buyer->id, $order->buyer->id);
        $this->assertSame($supplier->id, $order->supplier->id);
        $this->assertSame($order->id, $distribution->order->id);
        $this->assertSame($distributor->id, $distribution->distributor->id);
    }

    public function test_important_foreign_keys_and_indexes_exist(): void
    {
        $this->assertTrue(Schema::hasForeignKey('users', ['role_id']));
        $this->assertTrue(Schema::hasForeignKey('orders', ['buyer_id']));
        $this->assertTrue(Schema::hasForeignKey('orders', ['supplier_id']));
        $this->assertTrue(Schema::hasForeignKey('distributions', ['order_id']));
        $this->assertTrue(Schema::hasIndex('orders', ['status']));
        $this->assertTrue(Schema::hasIndex('inventory_transactions', ['product_id', 'created_at']));
        $this->assertTrue(Schema::hasIndex('distribution_tracking', ['distribution_id', 'created_at']));
    }
}
