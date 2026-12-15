<?php

namespace App\Http\Controllers\Api\V1;

use App\Exports\ReportExporter;
use App\Http\Controllers\Controller;
use App\Services\AuditLogger;
use App\Services\ReportService;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class ReportController extends Controller
{
    public function __construct(private ReportService $reports, private AuditLogger $audit) {}

    public function index(): JsonResponse
    {
        abort_unless(request()->user()->can('reports.view'), 403);

        return $this->ok(collect(ReportService::TYPES)->map(fn ($title, $key) => ['key' => $key, 'title' => $title])->values());
    }

    public function show(Request $request, string $type): JsonResponse
    {
        abort_unless($request->user()->can('reports.view'), 403);
        [$from, $to] = $this->period($request, $type);

        return $this->ok($this->reports->generate($type, $from, $to));
    }

    public function export(Request $request, string $type, ReportExporter $exporter)
    {
        abort_unless($request->user()->can('reports.export'), 403);
        $request->validate(['format' => ['required', Rule::in(['pdf', 'xlsx'])]]);
        [$from, $to] = $this->period($request, $type);

        $report = $this->reports->generate($type, $from, $to);
        $this->audit->log('report.exported', null, [], ['type' => $type, 'format' => $request->input('format'), 'from' => $from->toDateString(), 'to' => $to->toDateString()]);

        return $request->input('format') === 'pdf' ? $exporter->pdf($report) : $exporter->xlsx($report);
    }

    /** @return array{0: CarbonImmutable, 1: CarbonImmutable} */
    private function period(Request $request, string $type): array
    {
        abort_unless(array_key_exists($type, ReportService::TYPES), 404, 'Unknown report.');
        $data = $request->validate([
            'from' => ['nullable', 'date'],
            'to' => ['nullable', 'date', 'after_or_equal:from'],
        ]);

        $to = isset($data['to']) ? CarbonImmutable::parse($data['to']) : CarbonImmutable::today();
        $from = isset($data['from']) ? CarbonImmutable::parse($data['from']) : $to->startOfYear();
        abort_if($from->diffInDays($to) > 1830, 422, 'Please select a period of at most 5 years.');

        return [$from, $to];
    }
}
