<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\Cache;

class PlatformSetting extends Model
{
    protected $fillable = ['key', 'value'];

    protected function casts(): array
    {
        return ['value' => 'array'];
    }

    public const DEFAULTS = [
        'platform_name' => 'FLOWCASH',
        'support_email' => 'support@flowcash.app',
        'allow_registrations' => true,
        'maintenance_banner' => null,
        'trial_days' => 14,
        'default_plan' => 'starter',
        'default_currency' => 'USD',
    ];

    public static function all_settings(): array
    {
        return Cache::remember('platform_settings', 3600, function () {
            $stored = static::query()->pluck('value', 'key')->map(fn ($v) => is_array($v) && array_key_exists('v', $v) ? $v['v'] : $v)->all();

            return array_merge(self::DEFAULTS, $stored);
        });
    }

    public static function get(string $key, mixed $default = null): mixed
    {
        return static::all_settings()[$key] ?? $default;
    }

    public static function put(array $values): void
    {
        foreach ($values as $key => $value) {
            static::query()->updateOrCreate(['key' => $key], ['value' => ['v' => $value]]);
        }
        Cache::forget('platform_settings');
    }
}
