<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\Attachment;
use App\Models\Expense;
use App\Services\AttachmentService;
use App\Services\AuditLogger;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Attachments are tenant-scoped (global scope) and access is checked against the parent record.
 */
class AttachmentController extends Controller
{
    public function __construct(private AttachmentService $attachments, private AuditLogger $audit) {}

    public function download(Request $request, Attachment $attachment)
    {
        $this->authorizeParent($request, $attachment, false);

        return $this->attachments->download($attachment);
    }

    public function destroy(Request $request, Attachment $attachment): JsonResponse
    {
        $this->authorizeParent($request, $attachment, true);
        $this->audit->log('attachment.deleted', $attachment->attachable, ['file' => $attachment->original_name]);
        $this->attachments->delete($attachment);

        return $this->message('Attachment deleted.');
    }

    private function authorizeParent(Request $request, Attachment $attachment, bool $write): void
    {
        $parent = $attachment->attachable;
        abort_if($parent === null, 404);

        $user = $request->user();
        $allowed = match ($attachment->attachable_type) {
            'transaction' => $user->can($write ? 'transactions.create' : 'transactions.view'),
            'invoice' => $user->can($write ? 'invoices.manage' : 'invoices.view'),
            'expense' => $user->can('view', $parent) && (! $write || ($parent instanceof Expense && $parent->status === Expense::PENDING && $parent->requested_by === $user->id) || $user->can('expenses.process')),
            default => false,
        };

        abort_unless($allowed, 403);
    }
}
