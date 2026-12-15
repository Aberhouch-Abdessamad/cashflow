<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><title>Invoice {{ $invoice->number }}</title></head>
<body style="margin:0;background:#F5F7FA;font-family:'Plus Jakarta Sans',Arial,sans-serif;color:#172C45;">
<table width="100%" cellpadding="0" cellspacing="0" style="padding:32px 0;">
    <tr><td align="center">
        <table width="560" cellpadding="0" cellspacing="0" style="background:#FFFFFF;border-radius:12px;overflow:hidden;border:1px solid #E5E9F0;">
            <tr><td style="background:#172C45;padding:24px 32px;color:#FFFFFF;font-size:18px;font-weight:700;">{{ $company->name }}</td></tr>
            <tr><td style="padding:32px;">
                <p style="margin:0 0 16px;font-size:15px;">Hello {{ $invoice->customer->name }},</p>
                @if($customMessage)
                    <p style="margin:0 0 16px;font-size:14px;line-height:1.6;white-space:pre-line;">{{ $customMessage }}</p>
                @else
                    <p style="margin:0 0 16px;font-size:14px;line-height:1.6;">Please find attached invoice <strong>{{ $invoice->number }}</strong>. A summary is below.</p>
                @endif
                <table width="100%" cellpadding="0" cellspacing="0" style="margin:24px 0;border:1px solid #E5E9F0;border-radius:8px;">
                    <tr><td style="padding:12px 16px;font-size:13px;color:#64748B;">Invoice number</td><td align="right" style="padding:12px 16px;font-size:13px;font-weight:600;">{{ $invoice->number }}</td></tr>
                    <tr><td style="padding:12px 16px;font-size:13px;color:#64748B;border-top:1px solid #E5E9F0;">Due date</td><td align="right" style="padding:12px 16px;font-size:13px;font-weight:600;border-top:1px solid #E5E9F0;">{{ $invoice->due_date->format('M j, Y') }}</td></tr>
                    <tr><td style="padding:12px 16px;font-size:13px;color:#64748B;border-top:1px solid #E5E9F0;">Amount due</td><td align="right" style="padding:12px 16px;font-size:16px;font-weight:700;color:#2563EB;border-top:1px solid #E5E9F0;">{{ $invoice->currency }} {{ fmt_money($invoice->balance_due) }}</td></tr>
                </table>
                @if($invoice->terms)
                    <p style="margin:0;font-size:12px;color:#64748B;line-height:1.6;white-space:pre-line;">{{ $invoice->terms }}</p>
                @endif
            </td></tr>
            <tr><td style="padding:16px 32px;background:#F5F7FA;font-size:11px;color:#94A3B8;">Sent with FLOWCASH on behalf of {{ $company->name }}.</td></tr>
        </table>
    </td></tr>
</table>
</body>
</html>
