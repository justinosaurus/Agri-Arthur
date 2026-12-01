<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        Schema::create('orders', function (Blueprint $table) {
            $table->id();
            $table->string('reference', 30)->unique();
            $table->foreignId('buyer_id')->constrained('users')->restrictOnDelete();
            $table->foreignId('supplier_id')->constrained('users')->restrictOnDelete();
            $table->enum('status', [
                'Pending',
                'Confirmed',
                'Processing',
                'Ready for Distribution',
                'In Transit',
                'Delivered',
                'Cancelled',
            ])->default('Pending');
            $table->decimal('total_amount', 14, 2)->unsigned()->default(0);
            $table->string('delivery_address');
            $table->string('notes', 500)->nullable();
            $table->boolean('stock_deducted')->default(false);
            $table->dateTime('delivered_at')->nullable();
            $table->timestamps();

            $table->index('buyer_id', 'orders_buyer_id_index');
            $table->index('supplier_id', 'orders_supplier_id_index');
            $table->index('status', 'orders_status_index');
            $table->index('created_at', 'orders_created_at_index');
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('orders');
    }
};
