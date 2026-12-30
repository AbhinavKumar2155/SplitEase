import { Router } from 'express'
import {
  Anomaly,
  AuditLog,
  Expense,
  ExpenseSplit,
  Group,
  GroupMembership,
  ImportReport,
  Settlement
} from '../models'
import { AuthenticatedRequest } from '../middleware/auth'
import { asyncHandler, HttpError } from '../utils/http'
import { assertGroupAccess } from '../utils/access'
import {
  optionalString,
  requireId,
  requireString,
  requireStringArray
} from '../utils/validation'

export const groupsRouter = Router()

// Save or update a group workspace.
groupsRouter.post(
  '/groups',
  asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const uid = req.user?.uid
    if (!uid) throw new HttpError(401, 'Unauthorized')

    const id = requireId(req.body?.id, 'id')
    const name = requireString(req.body?.name, 'name', 255)
    const members = req.body?.members === undefined ? [] : requireStringArray(req.body.members, 'members', 500)
    const icon = optionalString(req.body?.icon, 'icon', 100) || 'home'
    const description = optionalString(req.body?.description, 'description', 2000) || ''
    const currency = optionalString(req.body?.currency, 'currency', 10) || 'USD'

    const existing = await Group.findById(id)
    if (existing && existing.ownerUid !== uid) {
      throw new HttpError(403, 'You do not own this group')
    }

    await Group.findOneAndUpdate(
      { _id: id },
      {
        $set: { name, members, icon, description, currency },
        $setOnInsert: { ownerUid: uid }
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    )

    res.json({ success: true, id })
  })
)

// List the signed-in user's groups.
groupsRouter.get(
  '/groups',
  asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const uid = req.user?.uid
    if (!uid) throw new HttpError(401, 'Unauthorized')

    const groups = await Group.find({ ownerUid: uid })
    res.json(
      groups.map((group) => ({
        id: group._id,
        name: group.name,
        members: group.members,
        icon: group.icon,
        description: group.description,
        ownerUid: group.ownerUid,
        currency: group.currency
      }))
    )
  })
)

// Delete a group and everything that belongs to it.
groupsRouter.delete(
  '/groups/:id',
  asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const uid = req.user?.uid
    if (!uid) throw new HttpError(401, 'Unauthorized')

    const groupId = requireId(req.params.id, 'id')
    const group = await Group.findById(groupId)
    if (!group) throw new HttpError(404, 'Group not found')
    if (group.ownerUid !== uid) throw new HttpError(403, 'You do not own this group')

    const expenseIds = (await Expense.find({ groupId }).distinct('_id')) as string[]
    const reportIds = (await ImportReport.find({ groupId }).distinct('_id')) as string[]

    await Promise.all([
      ExpenseSplit.deleteMany({ expenseId: { $in: expenseIds } }),
      Anomaly.deleteMany({ importId: { $in: reportIds } }),
      Expense.deleteMany({ groupId }),
      ImportReport.deleteMany({ groupId }),
      Settlement.deleteMany({ groupId }),
      GroupMembership.deleteMany({ groupId }),
      AuditLog.deleteMany({ entityId: { $in: [groupId, ...expenseIds] } }),
      Group.deleteOne({ _id: groupId })
    ])

    res.json({ success: true })
  })
)

// Record or update a member's join/leave dates.
groupsRouter.post(
  '/groups/:id/members',
  asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const uid = req.user?.uid
    if (!uid) throw new HttpError(401, 'Unauthorized')

    const groupId = requireId(req.params.id, 'id')
    await assertGroupAccess(groupId, uid)

    const userUid = requireString(req.body?.userUid, 'userUid', 128)
    const joinedAt = requireString(req.body?.joinedAt, 'joinedAt', 50)
    const leftAt = optionalString(req.body?.leftAt, 'leftAt', 50) || null
    const membershipId = `${groupId}:${userUid}`

    await GroupMembership.findOneAndUpdate(
      { _id: membershipId },
      { $set: { groupId, userUid, joinedAt, leftAt } },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    )

    res.json({ success: true })
  })
)
