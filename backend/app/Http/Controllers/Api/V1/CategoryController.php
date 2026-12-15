<?php

namespace App\Http\Controllers\Api\V1;

use App\Exceptions\FinancialOperationException;
use App\Http\Controllers\Controller;
use App\Http\Requests\Finance\CategoryRequest;
use App\Http\Resources\CategoryResource;
use App\Models\Category;
use App\Services\AuditLogger;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class CategoryController extends Controller
{
    public function __construct(private AuditLogger $audit) {}

    public function index(Request $request): JsonResponse
    {
        $categories = Category::query()
            ->when($request->query('type'), fn ($q, $t) => $q->where('type', $t))
            ->when($request->has('active'), fn ($q) => $q->where('is_active', $request->boolean('active')))
            ->withCount('transactions')
            ->orderBy('type')->orderBy('name')
            ->get();

        return $this->ok(CategoryResource::collection($categories));
    }

    public function store(CategoryRequest $request): JsonResponse
    {
        $category = Category::query()->create($request->validated() + ['is_active' => true]);
        $this->audit->log('category.created', $category, [], $category->only(['name', 'type']));

        return $this->created(new CategoryResource($category));
    }

    public function update(CategoryRequest $request, Category $category): JsonResponse
    {
        $data = $request->validated();
        unset($data['type']); // type is fixed once used

        $original = $category->getOriginal();
        $category->update($data);
        $this->audit->changes('category.updated', $category, $original);

        return $this->ok(new CategoryResource($category), 'Category updated.');
    }

    public function destroy(Category $category): JsonResponse
    {
        abort_unless(request()->user()->can('categories.manage'), 403);

        if ($category->transactions()->exists()) {
            throw FinancialOperationException::field('category', 'This category is used by transactions. Deactivate it instead.', 409);
        }

        $this->audit->log('category.deleted', $category, $category->only(['name', 'type']));
        $category->delete();

        return $this->message('Category deleted.');
    }
}
