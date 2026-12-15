<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\Company\DepartmentRequest;
use App\Models\Department;
use App\Services\AuditLogger;
use Illuminate\Http\JsonResponse;

class DepartmentController extends Controller
{
    public function __construct(private AuditLogger $audit) {}

    public function index(): JsonResponse
    {
        return $this->ok(Department::query()->with('manager:id,name')->orderBy('name')->get()->map(fn ($d) => [
            'id' => $d->id,
            'name' => $d->name,
            'code' => $d->code,
            'is_active' => $d->is_active,
            'manager' => $d->manager ? ['id' => $d->manager->id, 'name' => $d->manager->name] : null,
        ]));
    }

    public function store(DepartmentRequest $request): JsonResponse
    {
        $dept = Department::query()->create($request->validated());
        $this->audit->log('department.created', $dept, [], $dept->only('name'));

        return $this->created($dept);
    }

    public function update(DepartmentRequest $request, Department $department): JsonResponse
    {
        $original = $department->getOriginal();
        $department->update($request->validated());
        $this->audit->changes('department.updated', $department, $original);

        return $this->ok($department, 'Department updated.');
    }

    public function destroy(Department $department): JsonResponse
    {
        abort_unless(request()->user()->can('company.manage'), 403);
        $this->audit->log('department.deleted', $department, $department->only('name'));
        $department->delete();

        return $this->message('Department deleted.');
    }
}
