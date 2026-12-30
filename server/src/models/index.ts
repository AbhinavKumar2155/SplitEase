import { Schema, model } from 'mongoose'

// Every collection uses the application's own string id as MongoDB's _id.
// This keeps API ids stable and makes upserts a single indexed operation.

const userSchema = new Schema(
  {
    _id: { type: String, required: true },
    firstName: { type: String, default: '' },
    lastName: { type: String, default: '' },
    email: { type: String, default: '' },
    phone: { type: String, default: '' },
    avatar: { type: String, default: 'purple' }
  },
  { versionKey: false }
)

const groupSchema = new Schema(
  {
    _id: { type: String, required: true },
    name: { type: String, required: true },
    members: { type: [String], default: [] },
    icon: { type: String, default: 'home' },
    description: { type: String, default: '' },
    ownerUid: { type: String, required: true, index: true },
    currency: { type: String, default: 'USD' }
  },
  { versionKey: false }
)

const expenseSchema = new Schema(
  {
    _id: { type: String, required: true },
    groupId: { type: String, required: true, index: true },
    description: { type: String, required: true },
    amount: { type: Number, required: true },
    paidBy: { type: String, default: '' },
    splitType: { type: String, default: 'equal' },
    date: { type: String, default: '' },
    category: { type: String, default: 'general' },
    currency: { type: String, default: 'USD' },
    exchangeRate: { type: Number, default: 1 },
    isAnomaly: { type: Boolean, default: false },
    importId: { type: String, default: null }
  },
  { versionKey: false }
)
expenseSchema.index({ groupId: 1, date: -1 })

const auditLogSchema = new Schema(
  {
    _id: { type: String, required: true },
    entityId: { type: String, required: true, index: true },
    action: { type: String, required: true },
    userUid: { type: String, required: true },
    timestamp: { type: String, required: true },
    details: { type: String, default: '' }
  },
  { versionKey: false }
)

const settlementSchema = new Schema(
  {
    _id: { type: String, required: true },
    groupId: { type: String, required: true, index: true },
    paidBy: { type: String, required: true },
    paidTo: { type: String, required: true },
    amount: { type: Number, required: true },
    method: { type: String, default: 'cash' },
    status: { type: String, default: 'COMPLETED' },
    date: { type: String, default: '' }
  },
  { versionKey: false }
)

const groupMembershipSchema = new Schema(
  {
    _id: { type: String, required: true },
    groupId: { type: String, required: true, index: true },
    userUid: { type: String, required: true },
    joinedAt: { type: String, default: null },
    leftAt: { type: String, default: null }
  },
  { versionKey: false }
)

const expenseSplitSchema = new Schema(
  {
    _id: { type: String, required: true },
    expenseId: { type: String, required: true, index: true },
    userUid: { type: String, required: true },
    amount: { type: Number, required: true },
    type: { type: String, default: 'equal' }
  },
  { versionKey: false }
)

const importReportSchema = new Schema(
  {
    _id: { type: String, required: true },
    groupId: { type: String, required: true, index: true },
    date: { type: String, default: '' },
    rowsImported: { type: Number, default: 0 },
    issuesFixed: { type: Number, default: 0 },
    status: { type: String, default: 'Success' }
  },
  { versionKey: false }
)

const anomalySchema = new Schema(
  {
    _id: { type: String, required: true },
    importId: { type: String, required: true, index: true },
    rowNumber: { type: Number, default: 0 },
    issueType: { type: String, required: true },
    originalValue: { type: String, default: '' },
    actionTaken: { type: String, default: '' },
    finalStatus: { type: String, default: 'Unresolved' }
  },
  { versionKey: false }
)

export const User = model('User', userSchema)
export const Group = model('Group', groupSchema)
export const Expense = model('Expense', expenseSchema)
export const AuditLog = model('AuditLog', auditLogSchema)
export const Settlement = model('Settlement', settlementSchema)
export const GroupMembership = model('GroupMembership', groupMembershipSchema)
export const ExpenseSplit = model('ExpenseSplit', expenseSplitSchema)
export const ImportReport = model('ImportReport', importReportSchema)
export const Anomaly = model('Anomaly', anomalySchema)
