<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Invoice {{ $invoice->number }}</title>
<style>
    @page { margin: 36px 40px; }
    * { font-family: 'DejaVu Sans', sans-serif; }
    body { color: #172C45; font-size: 11px; }
    .muted { color: #64748B; }
    .right { text-align: right; }
    h1 { font-size: 26px; margin: 0; color: #172C45; letter-spacing: 1px; }
    table { width: 100%; border-collapse: collapse; }
    .items th { background: #172C45; color: #fff; font-size: 10px; text-transform: uppercase; padding: 8px; text-align: left; }
    .items td { padding: 8px; border-bottom: 1px solid #E5E9F0; vertical-align: top; }
    .totals td { padding: 5px 8px; }
    .totals .grand td { font-size: 14px; font-weight: bold; border-top: 2px solid #172C45; padding-top: 8px; }
    .badge { display: inline-block; padding: 3px 10px; border-radius: 10px; font-size: 10px; font-weight: bold; text-transform: uppercase; }
    .badge-paid { background: #DCFCE7; color: #16A36A; }
    .badge-overdue { background: #FEE2E2; color: #DC4C4C; }
    .badge-default { background: #DBEAFE; color: #2563EB; }
    .box { background: #F5F7FA; padding: 12px; border-radius: 6px; }
</style>
</head>
<body>
<table>
    <tr>
        <td style="width:55%;vertical-align:top;">
            @if($logo)<img src="{{ $logo }}" style="max-height:56px;max-width:180px;margin-bottom:8px;">@endif
            <div style="font-size:15px;font-weight:bold;">{{ $company->name }}</div>
            <div class="muted">
                @if($company->address){{ $company->address }}<br>@endif
                @if($company->city){{ $company->city }}@endif @if($company->country) {{ $company->country }}@endif<br>
                @if($company->email){{ $company->email }}<br>@endif
                @if($company->phone){{ $company->phone }}<br>@endif
                @if($company->tax_number)Tax ID: {{ $company->tax_number }}@endif
            </div>
        </td>
        <td class="right" style="vertical-align:top;">
            <h1>INVOICE</h1>
            <div style="font-size:13px;margin-top:4px;">{{ $invoice->number }}</div>
            @php $cls = $invoice->status === 'paid' ? 'badge-paid' : ($invoice->status === 'overdue' ? 'badge-overdue' : 'badge-default'); @endphp
            <div style="margin-top:8px;"><span class="badge {{ $cls }}">{{ str_replace('_', ' ', $invoice->status) }}</span></div>
        </td>
    </tr>
</table>

<table style="margin-top:28px;">
    <tr>
        <td style="width:55%;vertical-align:top;">
            <div class="muted" style="font-size:10px;text-transform:uppercase;margin-bottom:4px;">Bill to</div>
            <div style="font-weight:bold;font-size:12px;">{{ $invoice->customer->name }}</div>
            <div class="muted">
                @if($invoice->customer->company_name){{ $invoice->customer->company_name }}<br>@endif
                @if($invoice->customer->address){{ $invoice->customer->address }}<br>@endif
                @if($invoice->customer->city){{ $invoice->customer->city }} @endif{{ $invoice->customer->country }}<br>
                @if($invoice->customer->email){{ $invoice->customer->email }}<br>@endif
                @if($invoice->customer->tax_number)Tax ID: {{ $invoice->customer->tax_number }}@endif
            </div>
        </td>
        <td style="vertical-align:top;">
            <table class="box">
                <tr><td class="muted">Issue date</td><td class="right">{{ $invoice->issue_date->format('M j, Y') }}</td></tr>
                <tr><td class="muted">Due date</td><td class="right">{{ $invoice->due_date->format('M j, Y') }}</td></tr>
                @if($invoice->reference)<tr><td class="muted">Reference</td><td class="right">{{ $invoice->reference }}</td></tr>@endif
                <tr><td class="muted" style="padding-top:6px;">Balance due</td><td class="right" style="padding-top:6px;font-weight:bold;font-size:13px;">{{ $invoice->currency }} {{ fmt_money($invoice->balance_due) }}</td></tr>
            </table>
        </td>
    </tr>
</table>

<table class="items" style="margin-top:24px;">
    <thead>
    <tr>
        <th style="width:44%;">Description</th>
        <th class="right">Qty</th>
        <th class="right">Unit price</th>
        <th class="right">Disc.</th>
        <th class="right">Tax</th>
        <th class="right">Amount</th>
    </tr>
    </thead>
    <tbody>
    @foreach($invoice->items as $item)
        <tr>
            <td>{{ $item->description }}</td>
            <td class="right">{{ rtrim(rtrim((string) $item->quantity, '0'), '.') }}</td>
            <td class="right">{{ fmt_money($item->unit_price) }}</td>
            <td class="right">{{ \App\Support\Money::isPositive($item->discount_rate) ? fmt_rate($item->discount_rate).'%' : '—' }}</td>
            <td class="right">{{ \App\Support\Money::isPositive($item->tax_rate) ? fmt_rate($item->tax_rate).'%' : '—' }}</td>
            <td class="right">{{ fmt_money($item->line_total) }}</td>
        </tr>
    @endforeach
    </tbody>
</table>

<table style="margin-top:12px;">
    <tr>
        <td style="width:55%;vertical-align:top;padding-right:24px;">
            @if($invoice->notes)
                <div class="muted" style="font-size:10px;text-transform:uppercase;margin-bottom:4px;">Notes</div>
                <div style="white-space:pre-line;">{{ $invoice->notes }}</div>
            @endif
        </td>
        <td style="vertical-align:top;">
            <table class="totals">
                <tr><td class="muted">Subtotal</td><td class="right">{{ fmt_money($invoice->subtotal) }}</td></tr>
                @if(\App\Support\Money::isPositive($invoice->discount_total))
                    <tr><td class="muted">Discount</td><td class="right">−{{ fmt_money($invoice->discount_total) }}</td></tr>
                @endif
                <tr><td class="muted">Tax</td><td class="right">{{ fmt_money($invoice->tax_total) }}</td></tr>
                <tr class="grand"><td>Total ({{ $invoice->currency }})</td><td class="right">{{ fmt_money($invoice->total) }}</td></tr>
                @if(\App\Support\Money::isPositive($invoice->amount_paid))
                    <tr><td class="muted">Paid</td><td class="right">−{{ fmt_money($invoice->amount_paid) }}</td></tr>
                    <tr><td style="font-weight:bold;">Balance due</td><td class="right" style="font-weight:bold;">{{ fmt_money($invoice->balance_due) }}</td></tr>
                @endif
            </table>
        </td>
    </tr>
</table>

@if($invoice->terms)
    <div style="margin-top:28px;border-top:1px solid #E5E9F0;padding-top:12px;">
        <div class="muted" style="font-size:10px;text-transform:uppercase;margin-bottom:4px;">Terms & conditions</div>
        <div class="muted" style="white-space:pre-line;">{{ $invoice->terms }}</div>
    </div>
@endif

<div class="muted" style="position:fixed;bottom:0;left:0;right:0;text-align:center;font-size:9px;">Generated by FLOWCASH · {{ now()->format('M j, Y') }}</div>
</body>
</html>
