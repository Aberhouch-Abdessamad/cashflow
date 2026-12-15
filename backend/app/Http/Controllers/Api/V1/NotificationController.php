<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\NotificationPreference;
use App\Notifications\FlowcashNotification;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class NotificationController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $companyId = current_company()?->id;

        $query = $request->user()->notifications()
            ->where(fn ($q) => $q->whereNull('company_id')->orWhere('company_id', $companyId))
            ->when($request->boolean('unread'), fn ($q) => $q->whereNull('read_at'));

        $items = $query->paginate($this->perPage(20));
        $unread = $request->user()->unreadNotifications()
            ->where(fn ($q) => $q->whereNull('company_id')->orWhere('company_id', $companyId))->count();

        return $this->ok($items->through(fn ($n) => [
            'id' => $n->id,
            'type' => $n->data['type'] ?? null,
            'title' => $n->data['title'] ?? '',
            'body' => $n->data['body'] ?? '',
            'level' => $n->data['level'] ?? 'info',
            'url' => $n->data['url'] ?? null,
            'read_at' => $n->read_at?->toIso8601String(),
            'created_at' => $n->created_at->toIso8601String(),
        ]), meta: ['unread_count' => $unread]);
    }

    public function unreadCount(Request $request): JsonResponse
    {
        $companyId = current_company()?->id;

        return $this->ok(['count' => $request->user()->unreadNotifications()
            ->where(fn ($q) => $q->whereNull('company_id')->orWhere('company_id', $companyId))->count()]);
    }

    public function markRead(Request $request, string $id): JsonResponse
    {
        $request->user()->notifications()->whereKey($id)->firstOrFail()->markAsRead();

        return $this->message('Marked as read.');
    }

    public function markAllRead(Request $request): JsonResponse
    {
        $companyId = current_company()?->id;
        $request->user()->unreadNotifications()
            ->where(fn ($q) => $q->whereNull('company_id')->orWhere('company_id', $companyId))
            ->update(['read_at' => now()]);

        return $this->message('All notifications marked as read.');
    }

    public function destroy(Request $request, string $id): JsonResponse
    {
        $request->user()->notifications()->whereKey($id)->delete();

        return $this->message('Notification removed.');
    }

    public function preferences(Request $request): JsonResponse
    {
        $stored = $request->user()->notificationPreferences()->get()->keyBy('type');

        return $this->ok(collect(FlowcashNotification::types())->map(fn ($label, $type) => [
            'type' => $type,
            'label' => $label,
            'in_app' => $stored[$type]->in_app ?? true,
            'email' => $stored[$type]->email ?? true,
        ])->values());
    }

    public function updatePreferences(Request $request): JsonResponse
    {
        $types = array_keys(FlowcashNotification::types());
        $data = $request->validate([
            'preferences' => ['required', 'array'],
            'preferences.*.type' => ['required', 'string', 'in:'.implode(',', $types)],
            'preferences.*.in_app' => ['required', 'boolean'],
            'preferences.*.email' => ['required', 'boolean'],
        ]);

        foreach ($data['preferences'] as $pref) {
            NotificationPreference::query()->updateOrCreate(
                ['user_id' => $request->user()->id, 'type' => $pref['type']],
                ['in_app' => $pref['in_app'], 'email' => $pref['email']],
            );
        }

        return $this->preferences($request);
    }
}
