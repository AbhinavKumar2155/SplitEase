import { Router } from 'express'
import { Anomaly, Expense, ExpenseSplit, ImportReport } from '../models'
import { AuthenticatedRequest } from '../middleware/auth'
import { asyncHandler, HttpError } from '../utils/http'
import { assertGroupAccess } from '../utils/access'
import { requireString } from '../utils/validation'

export const anomaliesRouter = Router()

interface AnomalyView {
  id: string
  groupName: string
  expenseDescription: string
  amount: number | string
  issueType: string
  severity: string
  detectedDate: string
  suggestedAction: string
  status: string
}

function severityFor(issueType: string): string {
  if (issueType.includes('Duplicate')) return 'High'
  if (issueType.includes('Missing Required')) return 'Critical'
  if (issueType.includes('Precision')) return 'Low'
  return 'Medium'
}

// Anomaly dashboard: live amount checks plus anomalies saved by CSV imports.
anomaliesRouter.get(
  '/anomalies/dashboard',
  asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const uid = req.user?.uid
    if (!uid) throw new HttpError(401, 'Unauthorized')

    const groupId = requireString(req.query.groupId, 'groupId', 128)
    await assertGroupAccess(groupId, uid)

    const expenses = await Expense.find({ groupId })
    const reports = await ImportReport.find({ groupId })
    const reportIds = reports.map((report) => report._id)
    const reportDates = new Map(reports.map((report) => [report._id, report.date]))
    const anomalies = await Anomaly.find({ importId: { $in: reportIds } })
    const now = new Date().toISOString()

    const liveAnomalies: AnomalyView[] = []
    for (const expense of expenses) {
      if (expense.amount < 0) {
        liveAnomalies.push({
          id: `live-neg-${expense._id}`,
          groupName: groupId,
          expenseDescription: expense.description,
          amount: expense.amount,
          issueType: 'Negative Amount',
          severity: 'Critical',
          detectedDate: now,
          suggestedAction: 'Mark As Refund',
          status: 'Unresolved'
        })
      } else if (expense.amount === 0) {
        liveAnomalies.push({
          id: `live-zero-${expense._id}`,
          groupName: groupId,
          expenseDescription: expense.description,
          amount: expense.amount,
          issueType: 'Zero Amount',
          severity: 'Low',
          detectedDate: now,
          suggestedAction: 'Remove',
          status: 'Unresolved'
        })
      }
    }

    const importedAnomalies: AnomalyView[] = anomalies.map((anomaly) => ({
      id: anomaly._id,
      groupName: groupId,
      expenseDescription: anomaly.originalValue || 'Unknown',
      amount: 'N/A',
      issueType: anomaly.issueType,
      severity: severityFor(anomaly.issueType),
      detectedDate: reportDates.get(anomaly.importId) || now,
      suggestedAction: anomaly.actionTaken ? 'None' : 'Review',
      status: anomaly.finalStatus === 'Imported' ? 'Resolved' : 'Unresolved'
    }))

    const anomaliesList = [...liveAnomalies, ...importedAnomalies]
    const totalSpend = expenses.reduce((sum, expense) => sum + expense.amount, 0)
    const insights: string[] = []

    if (anomaliesList.length > 0) {
      insights.push(`${anomaliesList.length} anomalies need review in this group.`)
    } else {
      insights.push('No anomalies detected for this group.')
    }
    const negativeOrZero = liveAnomalies.length
    if (negativeOrZero > 0) {
      insights.push(`${negativeOrZero} expenses have a negative or zero amount.`)
    }
    const largest = expenses.reduce<{ description: string; amount: number } | null>(
      (max, expense) => (expense.amount > 0 && (!max || expense.amount > max.amount)
        ? { description: expense.description, amount: expense.amount }
        : max),
      null
    )
    if (largest) {
      insights.push(`Largest expense: ${largest.description} at ${largest.amount}.`)
    }
    insights.push(`Total recorded spend: ${totalSpend.toFixed(2)}.`)

    res.json({
      summaryStats: {
        total: anomaliesList.length,
        duplicates: anomaliesList.filter((a) => a.issueType.includes('Duplicate')).length,
        suspicious: anomaliesList.filter((a) => a.severity === 'High').length,
        negativeZero: liveAnomalies.length,
        currencyMismatch: anomaliesList.filter((a) => a.issueType.includes('Currency')).length,
        membershipViolations: anomaliesList.filter((a) => a.issueType.includes('Member')).length,
        resolved: anomaliesList.filter((a) => a.status === 'Resolved').length
      },
      insights,
      anomaliesList
    })
  })
)

// Resolve one anomaly. Live anomalies act on the expense; imported ones update the record.
anomaliesRouter.post(
  '/anomalies/resolve',
  asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const uid = req.user?.uid
    if (!uid) throw new HttpError(401, 'Unauthorized')

    const anomalyId = requireString(req.body?.anomalyId, 'anomalyId', 255)
    const action = requireString(req.body?.action, 'action', 100)

    if (anomalyId.startsWith('live-')) {
      const expenseId = anomalyId.split('-').slice(2).join('-')
      const expense = await Expense.findById(expenseId)
      if (!expense) throw new HttpError(404, 'Expense not found')
      await assertGroupAccess(expense.groupId, uid)

      if (action === 'Delete Duplicate' || action === 'Remove') {
        await Promise.all([
          ExpenseSplit.deleteMany({ expenseId }),
          Expense.deleteOne({ _id: expenseId })
        ])
      } else if (action === 'Mark As Refund') {
        await Expense.updateOne({ _id: expenseId }, { $set: { amount: Math.abs(expense.amount) } })
      } else {
        throw new HttpError(400, `Unsupported action: ${action}`)
      }
    } else {
      const anomaly = await Anomaly.findById(anomalyId)
      if (!anomaly) throw new HttpError(404, 'Anomaly not found')
      const report = await ImportReport.findById(anomaly.importId)
      if (!report) throw new HttpError(404, 'Import report not found')
      await assertGroupAccess(report.groupId, uid)

      await Anomaly.updateOne(
        { _id: anomalyId },
        { $set: { finalStatus: 'Imported', actionTaken: action } }
      )
    }

    res.json({ success: true })
  })
)
