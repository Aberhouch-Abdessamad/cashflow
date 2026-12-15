<?php

namespace App\Http\Controllers;

use App\Support\ApiResponse;
use Illuminate\Foundation\Auth\Access\AuthorizesRequests;

abstract class Controller
{
    use ApiResponse, AuthorizesRequests;

    protected function perPage(int $default = 15): int
    {
        return max(1, min(100, (int) request('per_page', $default)));
    }
}
