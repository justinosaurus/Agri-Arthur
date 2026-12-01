<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Distribution extends Model
{
    protected $fillable = [
        'reference',
        'order_id',
        'distributor_id',
        'destination',
        'status',
        'delivered_at',
    ];

    public const CREATED_AT = 'assigned_at';

    public const UPDATED_AT = 'updated_at';

    protected function casts(): array
    {
        return [
            'assigned_at' => 'datetime',
            'delivered_at' => 'datetime',
            'updated_at' => 'datetime',
        ];
    }

    public function order(): BelongsTo
    {
        return $this->belongsTo(Order::class);
    }

    public function distributor(): BelongsTo
    {
        return $this->belongsTo(User::class, 'distributor_id');
    }

    public function tracking(): HasMany
    {
        return $this->hasMany(DistributionTracking::class);
    }
}
