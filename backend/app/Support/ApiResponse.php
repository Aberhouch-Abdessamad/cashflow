<?php

namespace App\Support;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * Consistent JSON envelope: { success, message?, data, meta? }.
 */
trait ApiResponse
{
    protected function ok(mixed $data = null, ?string $message = null, int $status = 200, array $meta = []): JsonResponse
    {
        // Paginated resource collections: keep Laravel's pagination meta.
        if ($data instanceof JsonResource && $data->resource instanceof \Illuminate\Contracts\Pagination\Paginator) {
            $payload = $data->response()->getData(true);

            return response()->json(array_filter([
                'success' => true,
                'message' => $message,
                'data' => $payload['data'] ?? [],
                'meta' => array_merge($payload['meta'] ?? [], $meta) ?: null,
            ], fn ($v) => $v !== null), $status);
        }

        if ($data instanceof \Illuminate\Pagination\LengthAwarePaginator) {
            $meta = array_merge([
                'current_page' => $data->currentPage(),
                'last_page' => $data->lastPage(),
                'per_page' => $data->perPage(),
                'total' => $data->total(),
                'from' => $data->firstItem(),
                'to' => $data->lastItem(),
            ], $meta);
            $data = array_values($data->items());
        }

        if ($data instanceof JsonResource) {
            $data = $data->resolve(request());
        }

        return response()->json(array_filter([
            'success' => true,
            'message' => $message,
            'data' => $data,
            'meta' => $meta ?: null,
        ], fn ($v) => $v !== null), $status);
    }

    protected function created(mixed $data = null, string $message = 'Created successfully.'): JsonResponse
    {
        return $this->ok($data, $message, 201);
    }

    protected function message(string $message, int $status = 200): JsonResponse
    {
        return response()->json(['success' => true, 'message' => $message], $status);
    }
}
