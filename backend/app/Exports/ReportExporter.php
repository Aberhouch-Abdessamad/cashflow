<?php

namespace App\Exports;

use Barryvdh\DomPDF\Facade\Pdf;
use OpenSpout\Common\Entity\Row;
use OpenSpout\Common\Entity\Style\Style;
use OpenSpout\Writer\XLSX\Writer;
use Symfony\Component\HttpFoundation\BinaryFileResponse;
use Symfony\Component\HttpFoundation\Response;

/**
 * Renders any ReportService payload (summary + tables) to PDF or XLSX.
 */
class ReportExporter
{
    public function pdf(array $report): Response
    {
        $pdf = Pdf::loadView('pdf.report', ['report' => $report])->setPaper('a4', count($report['tables'][0]['columns'] ?? []) > 6 ? 'landscape' : 'portrait');

        return response($pdf->output(), 200, [
            'Content-Type' => 'application/pdf',
            'Content-Disposition' => 'attachment; filename="'.$this->filename($report, 'pdf').'"',
        ]);
    }

    public function xlsx(array $report): BinaryFileResponse
    {
        $path = tempnam(sys_get_temp_dir(), 'fc_report_').'.xlsx';
        $bold = (new Style)->setFontBold();
        $title = (new Style)->setFontBold()->setFontSize(14);

        $writer = new Writer;
        $writer->openToFile($path);
        $writer->addRow(Row::fromValues([$report['title'].' — '.$report['company']], $title));
        $writer->addRow(Row::fromValues(['Period', $report['from'].' to '.$report['to'], 'Currency', $report['currency']]));
        $writer->addRow(Row::fromValues([]));

        if (! empty($report['summary'])) {
            $writer->addRow(Row::fromValues(['Summary'], $bold));
            foreach ($report['summary'] as $label => $value) {
                $writer->addRow(Row::fromValues([$label, $this->cell($value)]));
            }
            $writer->addRow(Row::fromValues([]));
        }

        foreach ($report['tables'] ?? [] as $table) {
            $writer->addRow(Row::fromValues([$table['title']], $bold));
            $writer->addRow(Row::fromValues($table['columns'], $bold));
            foreach ($table['rows'] as $row) {
                $writer->addRow(Row::fromValues(array_map(fn ($v) => $this->cell($v), $row)));
            }
            if (! empty($table['footer'])) {
                $writer->addRow(Row::fromValues(array_map(fn ($v) => $this->cell($v), $table['footer']), $bold));
            }
            $writer->addRow(Row::fromValues([]));
        }

        $writer->close();

        return response()->download($path, $this->filename($report, 'xlsx'), [
            'Content-Type' => 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        ])->deleteFileAfterSend(true);
    }

    /** Numeric strings become spreadsheet numbers (display only — calculations happen server-side in decimal). */
    private function cell(mixed $value): mixed
    {
        if (is_string($value) && preg_match('/^-?\d+(\.\d+)?$/', $value)) {
            return $value + 0;
        }

        return $value;
    }

    private function filename(array $report, string $ext): string
    {
        return 'flowcash-'.$report['type'].'-'.$report['from'].'-to-'.$report['to'].'.'.$ext;
    }
}
