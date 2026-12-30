import { Router } from 'express'
import { AuditLog, Expense, ExpenseSplit, GroupMembership } from '../models'
import { AuthenticatedRequest } from '../middleware/auth'
import { asyncHandler, HttpError } from '../utils/http'
import { assertGroupAccess } from '../utils/access'
import { writeAuditLog } from '../utils/audit'
import { requireId, requireString } from '../utils/validation'

export const timelineRouter = Router()

const DAY_MS = 86_400_000

// Member timeline: memberships, prorated recurring expenses, and date conflicts.
timelineRouter.get(
  '/groups/:id/timeline',
  asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const uid = req.user?.uid
    if (!uid) throw new HttpError(401, 'Unauthorized')

    const groupId = requireId(req.params.id, 'id')
    await assertGroupAccess(groupId, uid)

    const [memberships, expenses, auditLogs] = await Promise.all([
      GroupMembership.find({ groupId }),
      Expense.find({ groupId }),
      AuditLog.find({ entityId: groupId }).sort({ timestamp: -1 })
    ])
    const expenseIds = expenses.map((expense) => expense._id)
    const splits = await ExpenseSplit.find({ expenseId: { $in: expenseIds } })

    interface ConflictView {
      id: string
      issue: string
      member: string
      expense: string
      expenseId: string
      splitId: string
      suggestedFix: string
      severity: string
    }

    const conflicts: ConflictView[] = []
    const prorated: Array<Record<string, unknown>> = []
    const membershipByUser = new Map(memberships.map((member) => [member.userUid, member]))

    for (const expense of expenses) {
      const expenseSplits = splits.filter((split) => split.expenseId === expense._id)
      const expenseTime = new Date(expense.date).getTime()
      const description = expense.description.toLowerCase()

      if (description.includes('rent') || description.includes('internet')) {
        prorated.push({
          expenseId: expense._id,
          description: expense.description,
          amount: expense.amount,
          splits: expenseSplits.map((split) => {
            const member = membershipByUser.get(split.userUid)
            let daysPresent = 30
            let notes = 'Full month'
            const joined = member?.joinedAt ? new Date(member.joinedAt).getTime() : NaN
            const left = member?.leftAt ? new Date(member.leftAt).getTime() : NaN
            if (!Number.isNaN(joined) && joined > expenseTime - 15 * DAY_MS) {
              daysPresent = 14
              notes = 'Joined mid-month'
            }
            if (!Number.isNaN(left) && left < expenseTime + 15 * DAY_MS) {
              daysPresent = 14
              notes = 'Left mid-month'
            }
            return { userUid: split.userUid, amount: split.amount, daysPresent, notes }
          })
        })
      }

      for (const split of expenseSplits) {
        const member = membershipByUser.get(split.userUid)
        if (!member) continue
        const joined = member.joinedAt ? new Date(member.joinedAt).getTime() : NaN
        const left = member.leftAt ? new Date(member.leftAt).getTime() : NaN
        let issue: string | null = null

        if (!Number.isNaN(joined) && joined > expenseTime) {
          issue = 'Member joined after expense date'
        } else if (!Number.isNaN(left) && left < expenseTime) {
          issue = 'Member left before expense date'
        }

        if (issue) {
          conflicts.push({
            id: `conflict-${split._id}`,
            issue,
            member: split.userUid,
            expense: expense.description,
            expenseId: expense._id,
            splitId: split._id,
            suggestedFix: 'Recalculate Split',
            severity: 'Critical'
          })
        }
      }
    }

    res.json({
      memberships: memberships.map((member) => ({
        id: member._id,
        group_id: member.groupId,
        user_uid: member.userUid,
        joined_at: member.joinedAt,
        left_at: member.leftAt
      })),
      conflicts,
      prorated,
      auditLogs: auditLogs.map((log) => ({
        id: log._id,
        entity_id: log.entityId,
        action: log.action,
        user_uid: log.userUid,
        timestamp: log.timestamp,
        details: log.details
      }))
    })
  })
)

// Resolve a member-date conflict by recalculating or excluding a split.
timelineRouter.post(
  '/groups/:id/timeline/resolve',
  asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const uid = req.user?.uid
    if (!uid) throw new HttpError(401, 'Unauthorized')

    const groupId = requireId(req.params.id, 'id')
    await assertGroupAccess(groupId, uid)

    const splitId = requireString(req.body?.splitId, 'splitId', 128)
    const expenseId = requireString(req.body?.expenseId, 'expenseId', 128)
    const action = requireString(req.body?.action, 'action', 100)

    const expense = await Expense.findOne({ _id: expenseId, groupId })
    if (!expense) throw new HttpError(404, 'Expense not found')

    if (action === 'Recalculate Split') {
      const splits = await ExpenseSplit.find({ expenseId })
      const totalAmount = splits.reduce((sum, split) => sum + split.amount, 0)

      await ExpenseSplit.deleteOne({ _id: splitId, expenseId })

      const remaining = await ExpenseSplit.find({ expenseId })
      if (remaining.length > 0) {
        const share = Math.round((totalAmount / remaining.length) * 100) / 100
        await ExpenseSplit.updateMany({ expenseId }, { $set: { amount: share } })
      }

      await writeAuditLog(
        groupId,
        'Split Recalculated',
        uid,
        'Automatically excluded invalid member and adjusted splits for expense.'
      )
    } else if (action === 'Exclude Member') {
      await ExpenseSplit.deleteOne({ _id: splitId, expenseId })
    } else {
      throw new HttpError(400, `Unsupported action: ${action}`)
    }

    res.json({ success: true })
  })
)
