<?php

namespace App\Mail;

use App\Models\Invoice;
use Illuminate\Bus\Queueable;
use Illuminate\Mail\Attachment;
use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;
use Illuminate\Queue\SerializesModels;

class InvoiceMail extends Mailable
{
    use Queueable, SerializesModels;

    public function __construct(public Invoice $invoice, protected string $pdf, public ?string $customMessage = null) {}

    public function envelope(): Envelope
    {
        return new Envelope(
            subject: "Invoice {$this->invoice->number} from {$this->invoice->company->name}",
            replyTo: array_filter([$this->invoice->company->email]),
        );
    }

    public function content(): Content
    {
        return new Content(view: 'emails.invoice', with: [
            'invoice' => $this->invoice,
            'company' => $this->invoice->company,
            'customMessage' => $this->customMessage,
        ]);
    }

    public function attachments(): array
    {
        return [Attachment::fromData(fn () => $this->pdf, $this->invoice->number.'.pdf')->withMime('application/pdf')];
    }
}
