import { randomUUID } from 'node:crypto'
import { AuditLog } from '../models'

/** Appends an audit log entry for an entity change. */
export async function writeAuditLog(
  entityId: string,
  action: string,
  userUid: string,
  details: string
): Promise<void> {
  await AuditLog.create({
    _id: randomUUID(),
    entityId,
    action,
    userUid,
    timestamp: new Date().toISOString(),
    details
  })
}
