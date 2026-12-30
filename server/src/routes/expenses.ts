import { randomUUID } from 'node:crypto'
import { Router } from 'express'
import { Anomaly, Expense, ExpenseSplit, ImportReport } from '../models'
import { AuthenticatedRequest } from '../middleware/auth'
import { asyncHandler, HttpError } from '../utils/http'
import { assertGroupAccess } from '../utils/access'
import { writeAuditLog } from '../utils/audit'
import {
  optionalNumber,
  optionalString,
  requireArray,
  requireId,
  requireNumber,
  requireObject,
  requireString
} from '../utils/validation'

export const expensesRouter = Router()

interface ExpenseFields {
  description: string
  amount: number
  paidBy: string
  splitType: string
  date: string
  category: string
  currency: string
  exchangeRate: number
}

function parseExpenseFields(input: Record<string, unknown>, label = ''): ExpenseFields {
  const prefix = label ? `${label}.` : ''
  return {
    description: requireString(input.description, `${prefix}description`, 500),
    amount: requireNumber(input.amount, `${prefix}amount`, { min: -1e12, max: 1e12 }),
    paidBy: optionalString(input.paidBy, `${prefix}paidBy`, 255) || '',
    splitType: optionalString(input.splitType, `${prefix}splitType`, 50) || 'equal',
    date: optionalString(input.date, `${prefix}date`, 50) || new Date().toISOString().slice(0, 10),
    category: optionalString(input.category, `${prefix}category`, 100) || 'general',
    currency: optionalString(input.currency, `${prefix}currency`, 10) || 'USD',
    exchangeRate:
      optionalNumber(input.exchangeRate, `${prefix}exchangeRate`, { min: 0.000001, max: 1e9 }) ?? 1
  }
}

// Create or update an expense. Flags a possible duplicate amount as an anomaly.
expensesRouter.post(
  '/expenses',
  asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const uid = req.user?.uid
    if (!uid) throw new HttpError(401, 'Unauthorized')

    const id = requireId(req.body?.id, 'id')
    const groupId = requireId(req.body?.groupId, 'groupId')
    await assertGroupAccess(groupId, uid)

    const fields = parseExpenseFields(req.body || {})
    const duplicate = await Expense.exists({
      groupId,
      amount: fields.amount,
      _id: { $ne: id }
    })
    const isAnomaly = Boolean(duplicate)

    await Expense.findOneAndUpdate(
      { _id: id },
      { $set: { groupId, ...fields, isAnomaly } },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    )

    const action = req.body?._isUpdate ? 'UPDATE' : 'CREATE'
    await writeAuditLog(
      id,
      action,
      uid,
      `Expense ${action}: ${fields.description} for ${fields.amount}`
    )

    res.json({ success: true, id, isAnomaly })
  })
)

// Bulk import expenses from CSV with an optional import report and anomaly list.
expensesRouter.post(
  '/expenses/bulk',
  asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const uid = req.user?.uid
    if (!uid) throw new HttpError(401, 'Unauthorized')

    const groupId = requireId(req.body?.groupId, 'groupId')
    await assertGroupAccess(groupId, uid)
    const expenses = requireArray(req.body?.expenses, 'expenses', 2000)

    let reportId: string | null = null
    if (req.body?.report !== undefined && req.body?.report !== null) {
      const report = requireObject(req.body.report, 'report')
      reportId = requireId(report.id, 'report.id')
      const date = requireString(report.date, 'report.date', 50)
      const rowsImported = requireNumber(report.rowsImported, 'report.rowsImported', {
        min: 0,
        max: 1_000_000,
        integer: true
      })
      const issuesFixed = requireNumber(report.issuesFixed, 'report.issuesFixed', {
        min: 0,
        max: 1_000_000,
        integer: true
      })
      const status = requireString(report.status, 'report.status', 50)

      await ImportReport.findOneAndUpdate(
        { _id: reportId },
        { $set: { groupId, date, rowsImported, issuesFixed, status } },
        { upsert: true, new: true, setDefaultsOnInsert: true }
      )
    }

    if (expenses.length > 0) {
      const operations = expenses.map((item, index) => {
        const expense = requireObject(item, `expenses[${index}]`)
        const id =
          expense.id === undefined
            ? randomUUID()
            : requireId(expense.id, `expenses[${index}].id`)
        const fields = parseExpenseFields(expense, `expenses[${index}]`)
        return {
          updateOne: {
            filter: { _id: id },
            update: {
              $set: { groupId, ...fields, isAnomaly: false, importId: reportId }
            },
            upsert: true
          }
        }
      })
      await Expense.bulkWrite(operations)
    }

    if (reportId && Array.isArray(req.body?.anomalies)) {
      const anomalies = requireArray(req.body.anomalies, 'anomalies', 5000)
      if (anomalies.length > 0) {
        const docs = anomalies.map((item, index) => {
          const anomaly = requireObject(item, `anomalies[${index}]`)
          return {
            _id: randomUUID(),
            importId: reportId,
            rowNumber: requireNumber(anomaly.rowNumber, `anomalies[${index}].rowNumber`, {
              min: 0,
              max: 10_000_000
            }),
            issueType: requireString(anomaly.issueType, `anomalies[${index}].issueType`, 255),
            originalValue: optionalString(anomaly.originalValue, `anomalies[${index}].originalValue`, 1000) || '',
            actionTaken: optionalString(anomaly.actionTaken, `anomalies[${index}].actionTaken`, 255) || '',
            finalStatus:
              optionalString(anomaly.finalStatus, `anomalies[${index}].finalStatus`, 50) || 'Unresolved'
          }
        })
        await Anomaly.insertMany(docs)
      }
    }

    await writeAuditLog(
      groupId,
      'BULK_CREATE',
      uid,
      `Bulk imported ${expenses.length} expenses`
    )

    res.json({ success: true, count: expenses.length })
  })
)

// Fetch the signed-in user's import history for a group.
expensesRouter.get(
  '/imports',
  asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const uid = req.user?.uid
    if (!uid) throw new HttpError(401, 'Unauthorized')

    const groupId = requireString(req.query.groupId, 'groupId', 128)
    await assertGroupAccess(groupId, uid)

    const reports = await ImportReport.find({ groupId }).sort({ date: -1 })
    res.json(
      reports.map((report) => ({
        id: report._id,
        group_id: report.groupId,
        date: report.date,
        rows_imported: report.rowsImported,
        issues_fixed: report.issuesFixed,
        status: report.status
      }))
    )
  })
)

// Fetch the expenses of a group.
expensesRouter.get(
  '/expenses',
  asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const uid = req.user?.uid
    if (!uid) throw new HttpError(401, 'Unauthorized')

    const groupId = requireString(req.query.groupId, 'groupId', 128)
    await assertGroupAccess(groupId, uid)

    const expenses = await Expense.find({ groupId }).sort({ date: -1, _id: -1 })
    res.json(
      expenses.map((expense) => ({
        id: expense._id,
        groupId: expense.groupId,
        description: expense.description,
        amount: expense.amount,
        paidBy: expense.paidBy,
        splitType: expense.splitType,
        date: expense.date,
        category: expense.category,
        currency: expense.currency || 'USD',
        exchangeRate: expense.exchangeRate || 1,
        isAnomaly: Boolean(expense.isAnomaly),
        importId: expense.importId
      }))
    )
  })
)

// Delete one expense and its splits.
expensesRouter.delete(
  '/expenses/:id',
  asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const uid = req.user?.uid
    if (!uid) throw new HttpError(401, 'Unauthorized')

    const expenseId = requireId(req.params.id, 'id')
    const expense = await Expense.findById(expenseId)
    if (!expense) throw new HttpError(404, 'Expense not found')
    await assertGroupAccess(expense.groupId, uid)

    await Promise.all([
      ExpenseSplit.deleteMany({ expenseId }),
      Expense.deleteOne({ _id: expenseId })
    ])
    await writeAuditLog(expenseId, 'DELETE', uid, `Deleted expense ${expenseId}`)

    res.json({ success: true })
  })
)
