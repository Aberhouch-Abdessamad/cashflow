import { Card, CardHeader } from '@/components/ui'
import { PageHeader } from '@/components/shared'
import { AuditLogTable } from '@/features/settings/OtherSettings'

export default function AdminActivityPage() {
  return (
    <>
      <PageHeader title="System activity & audit log" description="Sign-ins, administrative actions and financial events across the platform." />
      <Card>
        <CardHeader title="Audit trail" description="Append-only. Click a row to see the recorded changes." />
        <AuditLogTable endpoint="/admin/activity" showCompany />
      </Card>
    </>
  )
}
