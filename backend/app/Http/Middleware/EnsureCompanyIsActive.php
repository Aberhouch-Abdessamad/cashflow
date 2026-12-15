<?php

namespace App\Http\Middleware;

use App\Support\CurrentCompany;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Blocks write operations when the company is suspended or its subscription has lapsed.
 * Read access remains so the company can still view and export its data.
 */
class EnsureCompanyIsActive
{
    public function __construct(private CurrentCompany $current) {}

    public function handle(Request $request, Closure $next): Response
    {
        $company = $this->current->require();

        if ($company->status === 'suspended') {
            return response()->json([
                'success' => false,
                'message' => 'This company is suspended. Contact support to restore access.',
                'code' => 'company_suspended',
            ], 403);
        }

        if (! $request->isMethodSafe()) {
            $subscription = $company->subscription;
            if ($subscription && ! $subscription->grantsAccess()) {
                return response()->json([
                    'success' => false,
                    'message' => 'Your subscription has ended. Renew your plan to continue making changes.',
                    'code' => 'subscription_inactive',
                ], 402);
            }
        }

        return $next($request);
    }
}
