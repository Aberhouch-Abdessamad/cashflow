<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Http\Controllers\Api\V1\SupportTicketController;
use App\Http\Controllers\Controller;
use App\Models\ContactMessage;
use App\Models\SupportTicket;
use App\Models\SupportTicketMessage;
use App\Models\User;
use App\Notifications\SupportTicketUpdated;
use App\Services\AuditLogger;
use App\Services\NotificationTargets;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class SupportController extends Controller
{
    public function __construct(private AuditLogger $audit, private NotificationTargets $targets) {}

    public function index(Request $request): JsonResponse
    {
        $tickets = SupportTicket::query()->with(['user:id,name', 'company:id,uuid,name', 'assignee:id,name'])->withCount('messages')
            ->when($request->query('status'), fn ($q, $v) => $q->whereIn('status', explode(',', $v)))
            ->when($request->query('priority'), fn ($q, $v) => $q->where('priority', $v))
            ->when($request->query('search'), fn ($q, $s) => $q->where(fn ($w) => $w->where('subject', 'like', "%{$s}%")->orWhere('reference', 'like', "%{$s}%")))
            ->orderByRaw("FIELD(status, 'open', 'in_progress', 'waiting', 'resolved', 'closed')")
            ->orderByRaw("FIELD(priority, 'urgent', 'high', 'normal', 'low')")
            ->latest('last_reply_at')->paginate($this->perPage(20));

        return $this->ok($tickets->through(fn ($t) => SupportTicketController::present($t)), meta: [
            'counts' => SupportTicket::query()->selectRaw('status, COUNT(*) as c')->groupBy('status')->pluck('c', 'status'),
        ]);
    }

    public function show(SupportTicket $ticket): JsonResponse
    {
        $ticket->load(['user:id,name,email', 'company:id,uuid,name', 'assignee:id,name']);

        return $this->ok(array_merge(SupportTicketController::present($ticket), [
            'requester_email' => $ticket->user?->email,
            'messages' => $ticket->messages()->with('user:id,name')->get()->map(fn ($m) => [
                'id' => $m->id, 'body' => $m->body, 'is_staff' => $m->is_staff, 'author' => $m->user?->name,
                'created_at' => $m->created_at->toIso8601String(),
            ]),
            'staff' => User::query()->where('is_super_admin', true)->get(['id', 'name']),
        ]));
    }

    public function reply(Request $request, SupportTicket $ticket): JsonResponse
    {
        $data = $request->validate([
            'message' => ['required', 'string', 'max:5000'],
            'status' => ['nullable', Rule::in(SupportTicket::STATUSES)],
        ]);

        SupportTicketMessage::query()->forceCreate([
            'support_ticket_id' => $ticket->id, 'user_id' => $request->user()->id, 'body' => $data['message'], 'is_staff' => true,
        ]);
        $status = $data['status'] ?? 'waiting';
        $ticket->forceFill([
            'status' => $status,
            'last_reply_at' => now(),
            'assigned_to' => $ticket->assigned_to ?? $request->user()->id,
            'resolved_at' => in_array($status, ['resolved', 'closed'], true) ? now() : null,
        ])->save();

        if ($ticket->user) {
            try {
                $this->targets->send([$ticket->user], new SupportTicketUpdated($ticket->id, $ticket->reference, $ticket->subject, 'Support replied to your request.', false, $ticket->company_id));
            } catch (\Throwable) {
            }
        }

        return $this->show($ticket);
    }

    public function update(Request $request, SupportTicket $ticket): JsonResponse
    {
        $data = $request->validate([
            'status' => ['sometimes', Rule::in(SupportTicket::STATUSES)],
            'priority' => ['sometimes', Rule::in(['low', 'normal', 'high', 'urgent'])],
            'assigned_to' => ['nullable', Rule::exists('users', 'id')->where('is_super_admin', true)],
        ]);

        $old = $ticket->only(['status', 'priority', 'assigned_to']);
        $ticket->forceFill($data + (isset($data['status']) && in_array($data['status'], ['resolved', 'closed'], true) ? ['resolved_at' => now()] : []))->save();
        $this->audit->log('admin.support_ticket_updated', $ticket, $old, $data, null, $ticket->company_id);

        return $this->show($ticket);
    }

    public function contactMessages(Request $request): JsonResponse
    {
        $messages = ContactMessage::query()
            ->when($request->query('unhandled'), fn ($q) => $q->whereNull('handled_at'))
            ->latest()->paginate($this->perPage(20));

        return $this->ok($messages);
    }

    public function markContactHandled(ContactMessage $message): JsonResponse
    {
        $message->forceFill(['handled_at' => now()])->save();

        return $this->message('Marked as handled.');
    }
}
