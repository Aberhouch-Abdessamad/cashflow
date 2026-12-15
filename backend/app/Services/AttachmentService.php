<?php

namespace App\Services;

use App\Models\Attachment;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * Stores uploads on a private disk (local or S3-compatible) under a per-company prefix
 * with random file names. Files are only served through authorized API endpoints.
 */
class AttachmentService
{
    public function store(Model $attachable, UploadedFile $file): Attachment
    {
        $disk = config('flowcash.uploads.disk');
        $companyId = $attachable->company_id;
        $ext = strtolower($file->guessExtension() ?: $file->getClientOriginalExtension() ?: 'bin');
        $path = $file->storeAs(
            "companies/{$companyId}/".Str::plural($attachable->getMorphClass()).'/'.now()->format('Y/m'),
            Str::uuid().'.'.$ext,
            ['disk' => $disk, 'visibility' => 'private'],
        );

        $attachment = new Attachment;
        $attachment->forceFill([
            'company_id' => $companyId,
            'attachable_type' => $attachable->getMorphClass(),
            'attachable_id' => $attachable->getKey(),
            'disk' => $disk,
            'path' => $path,
            'original_name' => Str::limit(basename($file->getClientOriginalName()), 200, ''),
            'mime_type' => $file->getMimeType() ?: 'application/octet-stream',
            'size' => $file->getSize(),
            'checksum' => hash_file('sha256', $file->getRealPath()),
            'uploaded_by' => auth()->id(),
        ])->save();

        return $attachment;
    }

    public function download(Attachment $attachment): StreamedResponse
    {
        return Storage::disk($attachment->disk)->download($attachment->path, $attachment->original_name, [
            'Content-Type' => $attachment->mime_type,
        ]);
    }

    public function delete(Attachment $attachment): void
    {
        Storage::disk($attachment->disk)->delete($attachment->path);
        $attachment->delete();
    }
}
