import { Router } from 'express'
import { Settlement } from '../models'
import { AuthenticatedRequest } from '../middleware/auth'
import { asyncHandler, HttpError } from '../utils/http'
import { assertGroupAccess } from '../utils/access'
import { writeAuditLog } from '../utils/audit'
import {
  optionalString,
  requireId,
  requireNumber,
  requireObject,
  requireString
} from '../utils/validation'

export const settlementsRouter = Router()

// Record a settlement between two members.
settlementsRouter.post(
  '/settlements',
  asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const uid = req.user?.uid
    if (!uid) throw new HttpError(401, 'Unauthorized')

    const body = requireObject(req.body, 'body')
    const id = requireId(body.id, 'id')
    const groupId = requireId(body.groupId, 'groupId')
    await assertGroupAccess(groupId, uid)

    const paidBy = requireString(body.paidBy, 'paidBy', 255)
    const paidTo = requireString(body.paidTo, 'paidTo', 255)
    const amount = requireNumber(body.amount, 'amount', { min: 0.01, max: 1e12 })
    const method = optionalString(body.method, 'method', 50) || 'cash'
    const date = optionalString(body.date, 'date', 50) || new Date().toISOString().slice(0, 10)

    await Settlement.findOneAndUpdate(
      { _id: id },
      { $set: { groupId, paidBy, paidTo, amount, method, status: 'COMPLETED', date } },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    )

    await writeAuditLog(
      groupId,
      'SETTLEMENT',
      uid,
      `Settled ${amount} from ${paidBy} to ${paidTo}`
    )

    res.json({ success: true })
  })
)

// List the settlements of a group.
settlementsRouter.get(
  '/settlements',
  asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const uid = req.user?.uid
    if (!uid) throw new HttpError(401, 'Unauthorized')

    const groupId = requireString(req.query.groupId, 'groupId', 128)
    await assertGroupAccess(groupId, uid)

    const settlements = await Settlement.find({ groupId }).sort({ date: -1 })
    res.json(
      settlements.map((settlement) => ({
        id: settlement._id,
        group_id: settlement.groupId,
        paid_by: settlement.paidBy,
        paid_to: settlement.paidTo,
        amount: settlement.amount,
        method: settlement.method,
        status: settlement.status,
        date: settlement.date
      }))
    )
  })
)
