<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\Company\StoreCompanyRequest;
use App\Http\Requests\Company\UpdateCompanyRequest;
use App\Models\Company;
use App\Services\AuditLogger;
use App\Services\CompanyService;
use App\Services\SessionService;
use App\Support\CurrentCompany;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

class CompanyController extends Controller
{
    public function __construct(
        private CompanyService $companies,
        private SessionService $session,
        private AuditLogger $audit,
        private CurrentCompany $current,
    ) {}

    /** POST /companies — create an additional company owned by the user. */
    public function store(StoreCompanyRequest $request): JsonResponse
    {
        $company = $this->companies->create($request->user(), $request->validated());
        $request->user()->forceFill(['current_company_id' => $company->id])->save();

        return $this->created($this->session->payload($request->user()->fresh(), $company), 'Company created.');
    }

    /** POST /companies/{uuid}/switch */
    public function switch(Request $request, string $uuid): JsonResponse
    {
        $company = Company::query()->where('uuid', $uuid)->firstOrFail();
        abort_unless($request->user()->belongsToCompany($company), 403, 'You do not have access to this company.');

        $request->user()->forceFill(['current_company_id' => $company->id])->save();

        return $this->ok($this->session->payload($request->user(), $company), 'Switched company.');
    }

    /** GET /company — current company context. */
    public function show(Request $request): JsonResponse
    {
        return $this->ok($this->session->companyContext($request->user(), $this->current->require()));
    }

    /** PUT /company */
    public function update(UpdateCompanyRequest $request): JsonResponse
    {
        $company = $this->current->require();
        $original = $company->getOriginal();
        $company->fill($request->validated())->save();
        $this->audit->changes('company.updated', $company, $original);

        return $this->ok($this->session->companyContext($request->user(), $company), 'Company settings saved.');
    }

    /** POST /company/logo */
    public function uploadLogo(Request $request): JsonResponse
    {
        abort_unless($request->user()->can('company.manage'), 403);
        $request->validate(['logo' => ['required', 'image', 'mimes:png,jpg,jpeg,webp', 'max:2048', 'dimensions:max_width=2000,max_height=2000']]);

        $company = $this->current->require();
        $disk = config('flowcash.uploads.disk');
        if ($company->logo_path) {
            Storage::disk($disk)->delete($company->logo_path);
        }

        $path = $request->file('logo')->storeAs("companies/{$company->id}/branding", Str::uuid().'.'.$request->file('logo')->guessExtension(), ['disk' => $disk]);
        $company->forceFill(['logo_path' => $path])->save();
        $this->audit->log('company.logo_updated', $company);

        return $this->ok(['logo_url' => $company->logoUrl()], 'Logo updated.');
    }

    /** GET /media/logos/{uuid} — logos are not secret but are served through the API (private disk). */
    public function logo(string $uuid)
    {
        $company = Company::query()->where('uuid', $uuid)->whereNotNull('logo_path')->firstOrFail();
        $disk = Storage::disk(config('flowcash.uploads.disk'));
        abort_unless($disk->exists($company->logo_path), 404);

        return $disk->response($company->logo_path, null, ['Cache-Control' => 'public, max-age=86400']);
    }
}
