<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>{{ $report['title'] }}</title>
<style>
    @page { margin: 32px 36px; }
    * { font-family: 'DejaVu Sans', sans-serif; }
    body { color: #172C45; font-size: 10px; }
    .muted { color: #64748B; }
    h1 { font-size: 20px; margin: 0 0 2px; }
    h2 { font-size: 12px; margin: 20px 0 6px; }
    table { width: 100%; border-collapse: collapse; }
    th { background: #172C45; color: #fff; text-align: left; padding: 6px; font-size: 9px; text-transform: uppercase; }
    td { padding: 5px 6px; border-bottom: 1px solid #E5E9F0; }
    .num { text-align: right; }
    tfoot td { font-weight: bold; border-top: 2px solid #172C45; }
    .summary td { border: none; padding: 4px 0; }
    .card { background: #F5F7FA; padding: 10px 12px; border-radius: 6px; }
</style>
</head>
<body>
    <table style="margin-bottom:16px;">
        <tr>
            <td style="border:none;padding:0;">
                <h1>{{ $report['title'] }}</h1>
                <div class="muted">{{ $report['company'] }} · {{ \Carbon\Carbon::parse($report['from'])->format('M j, Y') }} – {{ \Carbon\Carbon::parse($report['to'])->format('M j, Y') }} · {{ $report['currency'] }}</div>
            </td>
            <td style="border:none;padding:0;text-align:right;font-weight:bold;color:#2563EB;font-size:14px;">FLOWCASH</td>
        </tr>
    </table>

    @if(!empty($report['summary']))
        <div class="card">
            <table class="summary">
                @foreach($report['summary'] as $label => $value)
                    <tr><td class="muted">{{ $label }}</td><td class="num" style="font-weight:bold;">{{ is_numeric($value) && str_contains((string) $value, '.') ? fmt_money($value) : $value }}</td></tr>
                @endforeach
            </table>
        </div>
    @endif

    @foreach($report['tables'] ?? [] as $table)
        <h2>{{ $table['title'] }}</h2>
        <table>
            <thead><tr>@foreach($table['columns'] as $i => $col)<th class="{{ $i > 0 ? 'num' : '' }}">{{ $col }}</th>@endforeach</tr></thead>
            <tbody>
            @forelse($table['rows'] as $row)
                <tr>@foreach($row as $i => $cell)<td class="{{ $i > 0 ? 'num' : '' }}">{{ is_numeric($cell) && str_contains((string) $cell, '.') ? fmt_money($cell) : $cell }}</td>@endforeach</tr>
            @empty
                <tr><td colspan="{{ count($table['columns']) }}" class="muted" style="text-align:center;padding:12px;">No data for this period.</td></tr>
            @endforelse
            </tbody>
            @if(!empty($table['footer']))
                <tfoot><tr>@foreach($table['footer'] as $i => $cell)<td class="{{ $i > 0 ? 'num' : '' }}">{{ is_numeric($cell) && str_contains((string) $cell, '.') ? fmt_money($cell) : $cell }}</td>@endforeach</tr></tfoot>
            @endif
        </table>
    @endforeach

    @if(!empty($report['note']))<p class="muted" style="margin-top:16px;">{{ $report['note'] }}</p>@endif
    <p class="muted" style="margin-top:24px;font-size:8px;">Generated {{ \Carbon\Carbon::parse($report['generated_at'])->format('M j, Y H:i') }} UTC</p>
</body>
</html>
