<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\SupportTicket;
use App\Models\SupportTicketMessage;
use App\Models\User;
use App\Notifications\SupportTicketUpdated;
use App\Services\AuditLogger;
use App\Services\NotificationTargets;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/** Company-side support requests to the platform team. */
class SupportTicketController extends Controller
{
    public function __construct(private AuditLogger $audit, private NotificationTargets $targets) {}

    public function index(Request $request): JsonResponse
    {
        $tickets = SupportTicket::query()->where('company_id', current_company()->id)
            ->with('user:id,name')->withCount('messages')
            ->when($request->query('status'), fn ($q, $v) => $q->where('status', $v))
            ->latest('updated_at')->paginate($this->perPage());

        return $this->ok($tickets->through(fn ($t) => self::present($t)));
    }

    public function store(Request $request): JsonResponse
    {
        abort_unless($request->user()->can('support.manage'), 403);
        $data = $request->validate([
            'subject' => ['required', 'string', 'max:190'],
            'category' => ['required', 'in:general,billing,technical,account,feature_request'],
            'priority' => ['required', 'in:low,normal,high,urgent'],
            'message' => ['required', 'string', 'max:5000'],
        ]);

        $ticket = DB::transaction(function () use ($data, $request) {
            $ticket = new SupportTicket;
            $ticket->fill($data);
            $ticket->forceFill([
                'reference' => 'SUP-'.strtoupper(Str::random(8)),
                'company_id' => current_company()->id,
                'user_id' => $request->user()->id,
                'status' => 'open',
                'last_reply_at' => now(),
            ])->save();

            SupportTicketMessage::query()->forceCreate([
                'support_ticket_id' => $ticket->id, 'user_id' => $request->user()->id, 'body' => $data['message'], 'is_staff' => false,
            ]);

            return $ticket;
        });

        $this->audit->log('support.ticket_opened', $ticket, [], ['reference' => $ticket->reference]);
        $this->notifyStaff($ticket, 'New request opened.');

        return $this->created(self::present($ticket->load('user')), "Support request {$ticket->reference} submitted.");
    }

    public function show(SupportTicket $ticket): JsonResponse
    {
        abort_unless($ticket->company_id === current_company()->id, 404);

        return $this->ok(array_merge(self::present($ticket->load('user')), [
            'messages' => $ticket->messages()->with('user:id,name')->get()->map(fn ($m) => [
                'id' => $m->id, 'body' => $m->body, 'is_staff' => $m->is_staff,
                'author' => $m->is_staff ? 'FLOWCASH Support' : $m->user?->name,
                'created_at' => $m->created_at->toIso8601String(),
            ]),
        ]));
    }

    public function reply(Request $request, SupportTicket $ticket): JsonResponse
    {
        abort_unless($ticket->company_id === current_company()->id, 404);
        abort_if($ticket->status === 'closed', 409, 'This request is closed. Open a new one if you need more help.');
        $data = $request->validate(['message' => ['required', 'string', 'max:5000']]);

        SupportTicketMessage::query()->forceCreate([
            'support_ticket_id' => $ticket->id, 'user_id' => $request->user()->id, 'body' => $data['message'], 'is_staff' => false,
        ]);
        $ticket->forceFill(['status' => 'open', 'last_reply_at' => now()])->save();
        $this->notifyStaff($ticket, 'Customer replied.');

        return $this->show($ticket);
    }

    public static function present(SupportTicket $t): array
    {
        return [
            'id' => $t->id,
            'reference' => $t->reference,
            'subject' => $t->subject,
            'category' => $t->category,
            'priority' => $t->priority,
            'status' => $t->status,
            'user' => $t->user ? ['id' => $t->user->id, 'name' => $t->user->name] : null,
            'company' => $t->relationLoaded('company') && $t->company ? ['id' => $t->company->uuid, 'name' => $t->company->name] : null,
            'assignee' => $t->relationLoaded('assignee') && $t->assignee ? ['id' => $t->assignee->id, 'name' => $t->assignee->name] : null,
            'messages_count' => $t->messages_count ?? null,
            'last_reply_at' => $t->last_reply_at?->toIso8601String(),
            'resolved_at' => $t->resolved_at?->toIso8601String(),
            'created_at' => $t->created_at?->toIso8601String(),
        ];
    }

    private function notifyStaff(SupportTicket $ticket, string $update): void
    {
        try {
            $staff = $ticket->assigned_to
                ? User::query()->whereKey($ticket->assigned_to)->get()
                : User::query()->where('is_super_admin', true)->where('is_active', true)->get();
            $this->targets->send($staff, new SupportTicketUpdated($ticket->id, $ticket->reference, $ticket->subject, $update, true));
        } catch (\Throwable) {
        }
    }
}
