<?php

namespace App\Http\Middleware;

use App\Models\Company;
use App\Support\CurrentCompany;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Resolves the tenant for the request from the X-Company-Id header (company UUID),
 * falling back to the user's current company. Verifies active membership, then
 * scopes Spatie permissions to that company.
 */
class ResolveCurrentCompany
{
    public function __construct(private CurrentCompany $current) {}

    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();
        $header = $request->header('X-Company-Id');

        $company = $header
            ? Company::query()->where('uuid', $header)->first()
            : ($user->current_company_id ? Company::query()->find($user->current_company_id) : null);

        if (! $company) {
            return response()->json([
                'success' => false,
                'message' => 'No company selected.',
                'code' => 'company_required',
            ], 409);
        }

        $membership = $user->companies()
            ->where('companies.id', $company->id)
            ->first();

        if (! $membership || $membership->pivot->status !== 'active') {
            return response()->json([
                'success' => false,
                'message' => 'You do not have access to this company.',
                'code' => 'company_forbidden',
            ], 403);
        }

        $this->current->set($company);
        setPermissionsTeamId($company->id);
        $user->unsetRelation('roles')->unsetRelation('permissions');

        if ((int) $user->current_company_id !== $company->id) {
            $user->forceFill(['current_company_id' => $company->id])->saveQuietly();
        }

        return $next($request);
    }
}
