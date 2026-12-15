<?php

use App\Models\Company;
use App\Support\CurrentCompany;

if (! function_exists('current_company')) {
    function current_company(): ?Company
    {
        return app(CurrentCompany::class)->get();
    }
}

if (! function_exists('frontend_url')) {
    function frontend_url(string $path = ''): string
    {
        return config('flowcash.frontend_url').'/'.ltrim($path, '/');
    }
}

if (! function_exists('fmt_money')) {
    /** Formats a decimal string with thousands separators without converting to float. */
    function fmt_money(mixed $value, int $scale = 2): string
    {
        $str = (string) \App\Support\Money::round((string) ($value ?? '0'), $scale);
        $negative = str_starts_with($str, '-');
        $str = ltrim($str, '-');
        [$int, $dec] = array_pad(explode('.', $str, 2), 2, '');
        $int = strrev(implode(',', str_split(strrev($int), 3)));

        return ($negative ? '-' : '').$int.($scale > 0 ? '.'.str_pad($dec, $scale, '0') : '');
    }
}

if (! function_exists('fmt_rate')) {
    function fmt_rate(mixed $value): string
    {
        $s = rtrim(rtrim((string) $value, '0'), '.');

        return $s === '' ? '0' : $s;
    }
}
