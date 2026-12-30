// Freebuff Sites entry worker.
// Serves the built React app from static assets and provides the /api routes
// with the site's D1 database so the live URL works without a separate server.
// The Express + MongoDB API in server/ remains the local / Node-host backend.

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY, first_name TEXT NOT NULL DEFAULT '', last_name TEXT NOT NULL DEFAULT '',
    email TEXT NOT NULL DEFAULT '', phone TEXT NOT NULL DEFAULT '', avatar TEXT NOT NULL DEFAULT 'purple'
  )`,
  `CREATE TABLE IF NOT EXISTS groups (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, members TEXT NOT NULL DEFAULT '[]',
    icon TEXT NOT NULL DEFAULT 'home', description TEXT NOT NULL DEFAULT '',
    owner_uid TEXT NOT NULL, currency TEXT NOT NULL DEFAULT 'USD'
  )`,
  `CREATE TABLE IF NOT EXISTS expenses (
    id TEXT PRIMARY KEY, group_id TEXT NOT NULL, description TEXT NOT NULL, amount REAL NOT NULL,
    paid_by TEXT NOT NULL DEFAULT '', split_type TEXT NOT NULL DEFAULT 'equal', date TEXT NOT NULL DEFAULT '',
    category TEXT NOT NULL DEFAULT 'general', currency TEXT NOT NULL DEFAULT 'USD',
    exchange_rate REAL NOT NULL DEFAULT 1, is_anomaly INTEGER NOT NULL DEFAULT 0, import_id TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS audit_logs (
    id TEXT PRIMARY KEY, entity_id TEXT NOT NULL, action TEXT NOT NULL, user_uid TEXT NOT NULL,
    timestamp TEXT NOT NULL, details TEXT NOT NULL DEFAULT ''
  )`,
  `CREATE TABLE IF NOT EXISTS settlements (
    id TEXT PRIMARY KEY, group_id TEXT NOT NULL, paid_by TEXT NOT NULL, paid_to TEXT NOT NULL,
    amount REAL NOT NULL, method TEXT NOT NULL DEFAULT 'cash', status TEXT NOT NULL DEFAULT 'COMPLETED',
    date TEXT NOT NULL DEFAULT ''
  )`,
  `CREATE TABLE IF NOT EXISTS group_memberships (
    id TEXT PRIMARY KEY, group_id TEXT NOT NULL, user_uid TEXT NOT NULL,
    joined_at TEXT, left_at TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS expense_splits (
    id TEXT PRIMARY KEY, expense_id TEXT NOT NULL, user_uid TEXT NOT NULL,
    amount REAL NOT NULL, type TEXT NOT NULL DEFAULT 'equal'
  )`,
  `CREATE TABLE IF NOT EXISTS import_reports (
    id TEXT PRIMARY KEY, group_id TEXT NOT NULL, date TEXT NOT NULL DEFAULT '',
    rows_imported INTEGER NOT NULL DEFAULT 0, issues_fixed INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'Success'
  )`,
  `CREATE TABLE IF NOT EXISTS anomalies (
    id TEXT PRIMARY KEY, import_id TEXT NOT NULL, row_number INTEGER NOT NULL DEFAULT 0,
    issue_type TEXT NOT NULL, original_value TEXT NOT NULL DEFAULT '',
    action_taken TEXT NOT NULL DEFAULT '', final_status TEXT NOT NULL DEFAULT 'Unresolved'
  )`
]

let schemaReady = null
function ensureSchema(db) {
  if (!schemaReady) {
    schemaReady = db.batch(SCHEMA.map((sql) => db.prepare(sql))).catch((err) => {
      schemaReady = null
      throw err
    })
  }
  return schemaReady
}

class HttpError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET,POST,DELETE,OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization'
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', ...CORS_HEADERS }
  })
}

function requireString(value, field, maxLength = 1000) {
  if (typeof value !== 'string') throw new HttpError(400, `${field} must be a string`)
  const trimmed = value.trim()
  if (trimmed.length === 0) throw new HttpError(400, `${field} is required`)
  if (trimmed.length > maxLength) throw new HttpError(400, `${field} must be at most ${maxLength} characters`)
  return trimmed
}

function optionalString(value, field, maxLength = 1000) {
  if (value === undefined || value === null) return undefined
  if (typeof value !== 'string') throw new HttpError(400, `${field} must be a string`)
  const trimmed = value.trim()
  if (trimmed.length > maxLength) throw new HttpError(400, `${field} must be at most ${maxLength} characters`)
  return trimmed
}

function requireId(value, field = 'id') {
  if (typeof value !== 'string') throw new HttpError(400, `${field} must be a string`)
  const trimmed = value.trim()
  if (trimmed.length === 0 || trimmed.length > 128) {
    throw new HttpError(400, `${field} must be between 1 and 128 characters`)
  }
  if (/[$\0]/.test(trimmed)) throw new HttpError(400, `${field} contains unsupported characters`)
  return trimmed
}

function requireNumber(value, field, options = {}) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new HttpError(400, `${field} must be a finite number`)
  }
  if (options.integer && !Number.isInteger(value)) throw new HttpError(400, `${field} must be an integer`)
  if (options.min !== undefined && value < options.min) {
    throw new HttpError(400, `${field} must be at least ${options.min}`)
  }
  if (options.max !== undefined && value > options.max) {
    throw new HttpError(400, `${field} must be at most ${options.max}`)
  }
  return value
}

function optionalNumber(value, field, options = {}) {
  if (value === undefined || value === null) return undefined
  return requireNumber(value, field, options)
}

function requireStringArray(value, field, maxItems = 1000) {
  if (!Array.isArray(value)) throw new HttpError(400, `${field} must be an array`)
  if (value.length > maxItems) throw new HttpError(400, `${field} must have at most ${maxItems} items`)
  return value.map((item, index) => requireString(item, `${field}[${index}]`, 255))
}

function requireArray(value, field, maxItems) {
  if (!Array.isArray(value)) throw new HttpError(400, `${field} must be an array`)
  if (value.length > maxItems) throw new HttpError(400, `${field} must have at most ${maxItems} items`)
  return value
}

function requireObject(value, field) {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new HttpError(400, `${field} must be an object`)
  }
  return value
}

function today() {
  return new Date().toISOString().slice(0, 10)
}

function parseExpenseFields(input, label = '') {
  const prefix = label ? `${label}.` : ''
  return {
    description: requireString(input.description, `${prefix}description`, 500),
    amount: requireNumber(input.amount, `${prefix}amount`, { min: -1e12, max: 1e12 }),
    paidBy: optionalString(input.paidBy, `${prefix}paidBy`, 255) || '',
    splitType: optionalString(input.splitType, `${prefix}splitType`, 50) || 'equal',
    date: optionalString(input.date, `${prefix}date`, 50) || today(),
    category: optionalString(input.category, `${prefix}category`, 100) || 'general',
    currency: optionalString(input.currency, `${prefix}currency`, 10) || 'USD',
    exchangeRate: optionalNumber(input.exchangeRate, `${prefix}exchangeRate`, { min: 0.000001, max: 1e9 }) ?? 1
  }
}

function groupView(row) {
  let members = []
  try {
    members = JSON.parse(row.members || '[]')
  } catch {
    members = []
  }
  return {
    id: row.id,
    name: row.name,
    members,
    icon: row.icon,
    description: row.description,
    ownerUid: row.owner_uid,
    currency: row.currency
  }
}

async function getGroup(db, groupId) {
  return db.prepare('SELECT * FROM groups WHERE id = ?').bind(groupId).first()
}

async function assertGroupAccess(db, groupId, uid) {
  const group = await getGroup(db, groupId)
  if (!group) throw new HttpError(404, 'Group not found')
  const members = groupView(group).members
  if (group.owner_uid !== uid && !members.includes(uid)) {
    throw new HttpError(403, 'You do not have access to this group')
  }
  return group
}

async function writeAuditLog(db, entityId, action, userUid, details) {
  await db
    .prepare('INSERT INTO audit_logs (id, entity_id, action, user_uid, timestamp, details) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(crypto.randomUUID(), entityId, action, userUid, new Date().toISOString(), details)
    .run()
}

function authenticate(request) {
  const authHeader = request.headers.get('authorization')
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw new HttpError(401, 'Unauthorized: Missing token')
  }
  const token = authHeader.slice('Bearer '.length).trim()
  if (!token) throw new HttpError(401, 'Unauthorized: Missing token')
  if (token.startsWith('mock-token-')) {
    const uid = token.slice('mock-token-'.length).trim()
    if (!uid) throw new HttpError(401, 'Unauthorized: Invalid token')
    return uid
  }
  throw new HttpError(401, 'Unauthorized: Invalid token session')
}

function severityFor(issueType) {
  if (issueType.includes('Duplicate')) return 'High'
  if (issueType.includes('Missing Required')) return 'Critical'
  if (issueType.includes('Precision')) return 'Low'
  return 'Medium'
}

async function handleApi(request, env, url) {
  const db = env.DB
  if (!db) {
    throw new HttpError(503, 'Database is not available on this site yet.')
  }
  await ensureSchema(db)

  const method = request.method.toUpperCase()
  const path = url.pathname

  if (method === 'GET' && path === '/api/health') {
    return json({ status: 'ok' })
  }

  if (method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS_HEADERS })

  const uid = authenticate(request)
  let body = {}
  if (method === 'POST') {
    try {
      const text = await request.text()
      body = text ? JSON.parse(text) : {}
    } catch {
      throw new HttpError(400, 'Invalid JSON body')
    }
    if (typeof body !== 'object' || body === null || Array.isArray(body)) body = {}
  }

  // Profile
  if (method === 'POST' && path === '/api/auth/register-profile') {
    const fields = ['firstName', 'lastName', 'email', 'phone', 'avatar']
    const updates = {}
    for (const field of fields) {
      const value = optionalString(body[field], field, 255)
      if (value !== undefined && value !== '') updates[field] = value
    }
    const existing = await db.prepare('SELECT id FROM users WHERE id = ?').bind(uid).first()
    if (!existing) {
      const row = {
        firstName: updates.firstName || '',
        lastName: updates.lastName || '',
        email: updates.email || '',
        phone: updates.phone || '',
        avatar: updates.avatar || 'purple'
      }
      await db
        .prepare('INSERT INTO users (id, first_name, last_name, email, phone, avatar) VALUES (?, ?, ?, ?, ?, ?)')
        .bind(uid, row.firstName, row.lastName, row.email, row.phone, row.avatar)
        .run()
    } else if (Object.keys(updates).length > 0) {
      const columnFor = { firstName: 'first_name', lastName: 'last_name', email: 'email', phone: 'phone', avatar: 'avatar' }
      const sets = []
      const values = []
      for (const [key, value] of Object.entries(updates)) {
        sets.push(`${columnFor[key]} = ?`)
        values.push(value)
      }
      await db.prepare(`UPDATE users SET ${sets.join(', ')} WHERE id = ?`).bind(...values, uid).run()
    }
    return json({ success: true, uid })
  }

  if (method === 'GET' && path === '/api/users/profile') {
    const user = await db.prepare('SELECT * FROM users WHERE id = ?').bind(uid).first()
    if (!user) throw new HttpError(404, 'Profile not found')
    return json({
      uid: user.id,
      firstName: user.first_name,
      lastName: user.last_name,
      email: user.email,
      phone: user.phone,
      avatar: user.avatar
    })
  }

  // Groups
  if (method === 'POST' && path === '/api/groups') {
    const id = requireId(body.id, 'id')
    const name = requireString(body.name, 'name', 255)
    const members = body.members === undefined ? [] : requireStringArray(body.members, 'members', 500)
    const icon = optionalString(body.icon, 'icon', 100) || 'home'
    const description = optionalString(body.description, 'description', 2000) || ''
    const currency = optionalString(body.currency, 'currency', 10) || 'USD'
    const existing = await getGroup(db, id)
    if (existing && existing.owner_uid !== uid) throw new HttpError(403, 'You do not own this group')
    await db
      .prepare(
        `INSERT INTO groups (id, name, members, icon, description, owner_uid, currency)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET name = excluded.name, members = excluded.members,
           icon = excluded.icon, description = excluded.description, currency = excluded.currency`
      )
      .bind(id, name, JSON.stringify(members), icon, description, uid, currency)
      .run()
    return json({ success: true, id })
  }

  if (method === 'GET' && path === '/api/groups') {
    const rows = await db.prepare('SELECT * FROM groups WHERE owner_uid = ?').bind(uid).all()
    return json((rows.results || []).map(groupView))
  }

  let match = path.match(/^\/api\/groups\/([^/]+)\/members$/)
  if (method === 'POST' && match) {
    const groupId = requireId(decodeURIComponent(match[1]), 'id')
    await assertGroupAccess(db, groupId, uid)
    const userUid = requireString(body.userUid, 'userUid', 128)
    const joinedAt = requireString(body.joinedAt, 'joinedAt', 50)
    const leftAt = optionalString(body.leftAt, 'leftAt', 50) || null
    const membershipId = `${groupId}:${userUid}`
    await db
      .prepare(
        `INSERT INTO group_memberships (id, group_id, user_uid, joined_at, left_at) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET group_id = excluded.group_id, user_uid = excluded.user_uid,
           joined_at = excluded.joined_at, left_at = excluded.left_at`
      )
      .bind(membershipId, groupId, userUid, joinedAt, leftAt)
      .run()
    return json({ success: true })
  }

  match = path.match(/^\/api\/groups\/([^/]+)\/timeline\/resolve$/)
  if (method === 'POST' && match) {
    const groupId = requireId(decodeURIComponent(match[1]), 'id')
    await assertGroupAccess(db, groupId, uid)
    const splitId = requireString(body.splitId, 'splitId', 128)
    const expenseId = requireString(body.expenseId, 'expenseId', 128)
    const action = requireString(body.action, 'action', 100)
    const expense = await db.prepare('SELECT * FROM expenses WHERE id = ? AND group_id = ?').bind(expenseId, groupId).first()
    if (!expense) throw new HttpError(404, 'Expense not found')
    if (action === 'Recalculate Split') {
      const splits = (await db.prepare('SELECT * FROM expense_splits WHERE expense_id = ?').bind(expenseId).all()).results || []
      const totalAmount = splits.reduce((sum, split) => sum + split.amount, 0)
      await db.prepare('DELETE FROM expense_splits WHERE id = ? AND expense_id = ?').bind(splitId, expenseId).run()
      const remaining = (await db.prepare('SELECT * FROM expense_splits WHERE expense_id = ?').bind(expenseId).all()).results || []
      if (remaining.length > 0) {
        const share = Math.round((totalAmount / remaining.length) * 100) / 100
        await db.prepare('UPDATE expense_splits SET amount = ? WHERE expense_id = ?').bind(share, expenseId).run()
      }
      await writeAuditLog(db, groupId, 'Split Recalculated', uid, 'Automatically excluded invalid member and adjusted splits for expense.')
    } else if (action === 'Exclude Member') {
      await db.prepare('DELETE FROM expense_splits WHERE id = ? AND expense_id = ?').bind(splitId, expenseId).run()
    } else {
      throw new HttpError(400, `Unsupported action: ${action}`)
    }
    return json({ success: true })
  }

  match = path.match(/^\/api\/groups\/([^/]+)\/timeline$/)
  if (method === 'GET' && match) {
    const groupId = requireId(decodeURIComponent(match[1]), 'id')
    await assertGroupAccess(db, groupId, uid)
    const memberships = (await db.prepare('SELECT * FROM group_memberships WHERE group_id = ?').bind(groupId).all()).results || []
    const expenses = (await db.prepare('SELECT * FROM expenses WHERE group_id = ?').bind(groupId).all()).results || []
    const auditLogs = (await db.prepare('SELECT * FROM audit_logs WHERE entity_id = ? ORDER BY timestamp DESC').bind(groupId).all()).results || []
    let splits = []
    if (expenses.length > 0) {
      const expenseIds = expenses.map((expense) => expense.id)
      const placeholders = expenseIds.map(() => '?').join(',')
      splits = (await db.prepare(`SELECT * FROM expense_splits WHERE expense_id IN (${placeholders})`).bind(...expenseIds).all()).results || []
    }
    const DAY_MS = 86_400_000
    const conflicts = []
    const prorated = []
    const membershipByUser = new Map(memberships.map((member) => [member.user_uid, member]))
    for (const expense of expenses) {
      const expenseSplits = splits.filter((split) => split.expense_id === expense.id)
      const expenseTime = new Date(expense.date).getTime()
      const description = expense.description.toLowerCase()
      if (description.includes('rent') || description.includes('internet')) {
        prorated.push({
          expenseId: expense.id,
          description: expense.description,
          amount: expense.amount,
          splits: expenseSplits.map((split) => {
            const member = membershipByUser.get(split.user_uid)
            let daysPresent = 30
            let notes = 'Full month'
            const joined = member && member.joined_at ? new Date(member.joined_at).getTime() : NaN
            const left = member && member.left_at ? new Date(member.left_at).getTime() : NaN
            if (!Number.isNaN(joined) && joined > expenseTime - 15 * DAY_MS) {
              daysPresent = 14
              notes = 'Joined mid-month'
            }
            if (!Number.isNaN(left) && left < expenseTime + 15 * DAY_MS) {
              daysPresent = 14
              notes = 'Left mid-month'
            }
            return { userUid: split.user_uid, amount: split.amount, daysPresent, notes }
          })
        })
      }
      for (const split of expenseSplits) {
        const member = membershipByUser.get(split.user_uid)
        if (!member) continue
        const joined = member.joined_at ? new Date(member.joined_at).getTime() : NaN
        const left = member.left_at ? new Date(member.left_at).getTime() : NaN
        let issue = null
        if (!Number.isNaN(joined) && joined > expenseTime) issue = 'Member joined after expense date'
        else if (!Number.isNaN(left) && left < expenseTime) issue = 'Member left before expense date'
        if (issue) {
          conflicts.push({
            id: `conflict-${split.id}`,
            issue,
            member: split.user_uid,
            expense: expense.description,
            expenseId: expense.id,
            splitId: split.id,
            suggestedFix: 'Recalculate Split',
            severity: 'Critical'
          })
        }
      }
    }
    return json({
      memberships: memberships.map((member) => ({
        id: member.id,
        group_id: member.group_id,
        user_uid: member.user_uid,
        joined_at: member.joined_at,
        left_at: member.left_at
      })),
      conflicts,
      prorated,
      auditLogs: auditLogs.map((log) => ({
        id: log.id,
        entity_id: log.entity_id,
        action: log.action,
        user_uid: log.user_uid,
        timestamp: log.timestamp,
        details: log.details
      }))
    })
  }

  match = path.match(/^\/api\/groups\/([^/]+)$/)
  if (method === 'DELETE' && match) {
    const groupId = requireId(decodeURIComponent(match[1]), 'id')
    const group = await getGroup(db, groupId)
    if (!group) throw new HttpError(404, 'Group not found')
    if (group.owner_uid !== uid) throw new HttpError(403, 'You do not own this group')
    const expenseIds = ((await db.prepare('SELECT id FROM expenses WHERE group_id = ?').bind(groupId).all()).results || []).map((r) => r.id)
    const reportIds = ((await db.prepare('SELECT id FROM import_reports WHERE group_id = ?').bind(groupId).all()).results || []).map((r) => r.id)
    const statements = []
    if (expenseIds.length > 0) {
      statements.push(db.prepare(`DELETE FROM expense_splits WHERE expense_id IN (${expenseIds.map(() => '?').join(',')})`).bind(...expenseIds))
    }
    if (reportIds.length > 0) {
      statements.push(db.prepare(`DELETE FROM anomalies WHERE import_id IN (${reportIds.map(() => '?').join(',')})`).bind(...reportIds))
    }
    const auditEntities = [groupId, ...expenseIds]
    statements.push(
      db.prepare('DELETE FROM expenses WHERE group_id = ?').bind(groupId),
      db.prepare('DELETE FROM import_reports WHERE group_id = ?').bind(groupId),
      db.prepare('DELETE FROM settlements WHERE group_id = ?').bind(groupId),
      db.prepare('DELETE FROM group_memberships WHERE group_id = ?').bind(groupId),
      db.prepare(`DELETE FROM audit_logs WHERE entity_id IN (${auditEntities.map(() => '?').join(',')})`).bind(...auditEntities),
      db.prepare('DELETE FROM groups WHERE id = ?').bind(groupId)
    )
    await db.batch(statements)
    return json({ success: true })
  }

  // Expenses
  if (method === 'POST' && path === '/api/expenses/bulk') {
    const groupId = requireId(body.groupId, 'groupId')
    await assertGroupAccess(db, groupId, uid)
    const expenses = requireArray(body.expenses, 'expenses', 2000)
    let reportId = null
    if (body.report !== undefined && body.report !== null) {
      const report = requireObject(body.report, 'report')
      reportId = requireId(report.id, 'report.id')
      const date = requireString(report.date, 'report.date', 50)
      const rowsImported = requireNumber(report.rowsImported, 'report.rowsImported', { min: 0, max: 1_000_000, integer: true })
      const issuesFixed = requireNumber(report.issuesFixed, 'report.issuesFixed', { min: 0, max: 1_000_000, integer: true })
      const status = requireString(report.status, 'report.status', 50)
      await db
        .prepare(
          `INSERT INTO import_reports (id, group_id, date, rows_imported, issues_fixed, status) VALUES (?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET group_id = excluded.group_id, date = excluded.date,
             rows_imported = excluded.rows_imported, issues_fixed = excluded.issues_fixed, status = excluded.status`
        )
        .bind(reportId, groupId, date, rowsImported, issuesFixed, status)
        .run()
    }
    const statements = []
    if (expenses.length > 0) {
      expenses.forEach((item, index) => {
        const expense = requireObject(item, `expenses[${index}]`)
        const id = expense.id === undefined ? crypto.randomUUID() : requireId(expense.id, `expenses[${index}].id`)
        const fields = parseExpenseFields(expense, `expenses[${index}]`)
        statements.push(
          db
            .prepare(
              `INSERT INTO expenses (id, group_id, description, amount, paid_by, split_type, date, category, currency, exchange_rate, is_anomaly, import_id)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
               ON CONFLICT(id) DO UPDATE SET group_id = excluded.group_id, description = excluded.description,
                 amount = excluded.amount, paid_by = excluded.paid_by, split_type = excluded.split_type,
                 date = excluded.date, category = excluded.category, currency = excluded.currency,
                 exchange_rate = excluded.exchange_rate, is_anomaly = 0, import_id = excluded.import_id`
            )
            .bind(id, groupId, fields.description, fields.amount, fields.paidBy, fields.splitType, fields.date, fields.category, fields.currency, fields.exchangeRate, reportId)
        )
      })
    }
    if (reportId && Array.isArray(body.anomalies)) {
      const anomalies = requireArray(body.anomalies, 'anomalies', 5000)
      anomalies.forEach((item, index) => {
        const anomaly = requireObject(item, `anomalies[${index}]`)
        statements.push(
          db
            .prepare(
              `INSERT INTO anomalies (id, import_id, row_number, issue_type, original_value, action_taken, final_status)
               VALUES (?, ?, ?, ?, ?, ?, ?)`
            )
            .bind(
              crypto.randomUUID(),
              reportId,
              requireNumber(anomaly.rowNumber, `anomalies[${index}].rowNumber`, { min: 0, max: 10_000_000 }),
              requireString(anomaly.issueType, `anomalies[${index}].issueType`, 255),
              optionalString(anomaly.originalValue, `anomalies[${index}].originalValue`, 1000) || '',
              optionalString(anomaly.actionTaken, `anomalies[${index}].actionTaken`, 255) || '',
              optionalString(anomaly.finalStatus, `anomalies[${index}].finalStatus`, 50) || 'Unresolved'
            )
        )
      })
    }
    if (statements.length > 0) await db.batch(statements)
    await writeAuditLog(db, groupId, 'BULK_CREATE', uid, `Bulk imported ${expenses.length} expenses`)
    return json({ success: true, count: expenses.length })
  }

  if (method === 'POST' && path === '/api/expenses') {
    const id = requireId(body.id, 'id')
    const groupId = requireId(body.groupId, 'groupId')
    await assertGroupAccess(db, groupId, uid)
    const fields = parseExpenseFields(body)
    const duplicate = await db
      .prepare('SELECT id FROM expenses WHERE group_id = ? AND amount = ? AND id <> ? LIMIT 1')
      .bind(groupId, fields.amount, id)
      .first()
    const isAnomaly = Boolean(duplicate)
    await db
      .prepare(
        `INSERT INTO expenses (id, group_id, description, amount, paid_by, split_type, date, category, currency, exchange_rate, is_anomaly, import_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)
         ON CONFLICT(id) DO UPDATE SET group_id = excluded.group_id, description = excluded.description,
           amount = excluded.amount, paid_by = excluded.paid_by, split_type = excluded.split_type,
           date = excluded.date, category = excluded.category, currency = excluded.currency,
           exchange_rate = excluded.exchange_rate, is_anomaly = excluded.is_anomaly`
      )
      .bind(id, groupId, fields.description, fields.amount, fields.paidBy, fields.splitType, fields.date, fields.category, fields.currency, fields.exchangeRate, isAnomaly ? 1 : 0)
      .run()
    const action = body._isUpdate ? 'UPDATE' : 'CREATE'
    await writeAuditLog(db, id, action, uid, `Expense ${action}: ${fields.description} for ${fields.amount}`)
    return json({ success: true, id, isAnomaly })
  }

  if (method === 'GET' && path === '/api/imports') {
    const groupId = requireString(url.searchParams.get('groupId'), 'groupId', 128)
    await assertGroupAccess(db, groupId, uid)
    const reports = (await db.prepare('SELECT * FROM import_reports WHERE group_id = ? ORDER BY date DESC').bind(groupId).all()).results || []
    return json(
      reports.map((report) => ({
        id: report.id,
        group_id: report.group_id,
        date: report.date,
        rows_imported: report.rows_imported,
        issues_fixed: report.issues_fixed,
        status: report.status
      }))
    )
  }

  if (method === 'GET' && path === '/api/expenses') {
    const groupId = requireString(url.searchParams.get('groupId'), 'groupId', 128)
    await assertGroupAccess(db, groupId, uid)
    const expenses = (await db.prepare('SELECT * FROM expenses WHERE group_id = ? ORDER BY date DESC, id DESC').bind(groupId).all()).results || []
    return json(
      expenses.map((expense) => ({
        id: expense.id,
        groupId: expense.group_id,
        description: expense.description,
        amount: expense.amount,
        paidBy: expense.paid_by,
        splitType: expense.split_type,
        date: expense.date,
        category: expense.category,
        currency: expense.currency || 'USD',
        exchangeRate: expense.exchange_rate || 1,
        isAnomaly: Boolean(expense.is_anomaly),
        importId: expense.import_id ?? null
      }))
    )
  }

  match = path.match(/^\/api\/expenses\/([^/]+)$/)
  if (method === 'DELETE' && match) {
    const expenseId = requireId(decodeURIComponent(match[1]), 'id')
    const expense = await db.prepare('SELECT * FROM expenses WHERE id = ?').bind(expenseId).first()
    if (!expense) throw new HttpError(404, 'Expense not found')
    await assertGroupAccess(db, expense.group_id, uid)
    await db.batch([
      db.prepare('DELETE FROM expense_splits WHERE expense_id = ?').bind(expenseId),
      db.prepare('DELETE FROM expenses WHERE id = ?').bind(expenseId)
    ])
    await writeAuditLog(db, expenseId, 'DELETE', uid, `Deleted expense ${expenseId}`)
    return json({ success: true })
  }

  // Settlements
  if (method === 'POST' && path === '/api/settlements') {
    const input = requireObject(body, 'body')
    const id = requireId(input.id, 'id')
    const groupId = requireId(input.groupId, 'groupId')
    await assertGroupAccess(db, groupId, uid)
    const paidBy = requireString(input.paidBy, 'paidBy', 255)
    const paidTo = requireString(input.paidTo, 'paidTo', 255)
    const amount = requireNumber(input.amount, 'amount', { min: 0.01, max: 1e12 })
    const settleMethod = optionalString(input.method, 'method', 50) || 'cash'
    const date = optionalString(input.date, 'date', 50) || today()
    await db
      .prepare(
        `INSERT INTO settlements (id, group_id, paid_by, paid_to, amount, method, status, date) VALUES (?, ?, ?, ?, ?, ?, 'COMPLETED', ?)
         ON CONFLICT(id) DO UPDATE SET group_id = excluded.group_id, paid_by = excluded.paid_by,
           paid_to = excluded.paid_to, amount = excluded.amount, method = excluded.method,
           status = 'COMPLETED', date = excluded.date`
      )
      .bind(id, groupId, paidBy, paidTo, amount, settleMethod, date)
      .run()
    await writeAuditLog(db, groupId, 'SETTLEMENT', uid, `Settled ${amount} from ${paidBy} to ${paidTo}`)
    return json({ success: true })
  }

  if (method === 'GET' && path === '/api/settlements') {
    const groupId = requireString(url.searchParams.get('groupId'), 'groupId', 128)
    await assertGroupAccess(db, groupId, uid)
    const settlements = (await db.prepare('SELECT * FROM settlements WHERE group_id = ? ORDER BY date DESC').bind(groupId).all()).results || []
    return json(
      settlements.map((settlement) => ({
        id: settlement.id,
        group_id: settlement.group_id,
        paid_by: settlement.paid_by,
        paid_to: settlement.paid_to,
        amount: settlement.amount,
        method: settlement.method,
        status: settlement.status,
        date: settlement.date
      }))
    )
  }

  // Anomalies
  if (method === 'GET' && path === '/api/anomalies/dashboard') {
    const groupId = requireString(url.searchParams.get('groupId'), 'groupId', 128)
    await assertGroupAccess(db, groupId, uid)
    const expenses = (await db.prepare('SELECT * FROM expenses WHERE group_id = ?').bind(groupId).all()).results || []
    const reports = (await db.prepare('SELECT * FROM import_reports WHERE group_id = ?').bind(groupId).all()).results || []
    const reportIds = reports.map((report) => report.id)
    const reportDates = new Map(reports.map((report) => [report.id, report.date]))
    let anomalyRows = []
    if (reportIds.length > 0) {
      anomalyRows = (await db.prepare(`SELECT * FROM anomalies WHERE import_id IN (${reportIds.map(() => '?').join(',')})`).bind(...reportIds).all()).results || []
    }
    const now = new Date().toISOString()
    const liveAnomalies = []
    for (const expense of expenses) {
      if (expense.amount < 0) {
        liveAnomalies.push({
          id: `live-neg-${expense.id}`,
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
          id: `live-zero-${expense.id}`,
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
    const importedAnomalies = anomalyRows.map((anomaly) => ({
      id: anomaly.id,
      groupName: groupId,
      expenseDescription: anomaly.original_value || 'Unknown',
      amount: 'N/A',
      issueType: anomaly.issue_type,
      severity: severityFor(anomaly.issue_type),
      detectedDate: reportDates.get(anomaly.import_id) || now,
      suggestedAction: anomaly.action_taken ? 'None' : 'Review',
      status: anomaly.final_status === 'Imported' ? 'Resolved' : 'Unresolved'
    }))
    const anomaliesList = [...liveAnomalies, ...importedAnomalies]
    const totalSpend = expenses.reduce((sum, expense) => sum + expense.amount, 0)
    const insights = []
    if (anomaliesList.length > 0) insights.push(`${anomaliesList.length} anomalies need review in this group.`)
    else insights.push('No anomalies detected for this group.')
    if (liveAnomalies.length > 0) insights.push(`${liveAnomalies.length} expenses have a negative or zero amount.`)
    const largest = expenses.reduce((max, expense) => (expense.amount > 0 && (!max || expense.amount > max.amount) ? { description: expense.description, amount: expense.amount } : max), null)
    if (largest) insights.push(`Largest expense: ${largest.description} at ${largest.amount}.`)
    insights.push(`Total recorded spend: ${totalSpend.toFixed(2)}.`)
    return json({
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
  }

  if (method === 'POST' && path === '/api/anomalies/resolve') {
    const anomalyId = requireString(body.anomalyId, 'anomalyId', 255)
    const action = requireString(body.action, 'action', 100)
    if (anomalyId.startsWith('live-')) {
      const expenseId = anomalyId.split('-').slice(2).join('-')
      const expense = await db.prepare('SELECT * FROM expenses WHERE id = ?').bind(expenseId).first()
      if (!expense) throw new HttpError(404, 'Expense not found')
      await assertGroupAccess(db, expense.group_id, uid)
      if (action === 'Delete Duplicate' || action === 'Remove') {
        await db.batch([
          db.prepare('DELETE FROM expense_splits WHERE expense_id = ?').bind(expenseId),
          db.prepare('DELETE FROM expenses WHERE id = ?').bind(expenseId)
        ])
      } else if (action === 'Mark As Refund') {
        await db.prepare('UPDATE expenses SET amount = ? WHERE id = ?').bind(Math.abs(expense.amount), expenseId).run()
      } else {
        throw new HttpError(400, `Unsupported action: ${action}`)
      }
    } else {
      const anomaly = await db.prepare('SELECT * FROM anomalies WHERE id = ?').bind(anomalyId).first()
      if (!anomaly) throw new HttpError(404, 'Anomaly not found')
      const report = await db.prepare('SELECT * FROM import_reports WHERE id = ?').bind(anomaly.import_id).first()
      if (!report) throw new HttpError(404, 'Import report not found')
      await assertGroupAccess(db, report.group_id, uid)
      await db.prepare('UPDATE anomalies SET final_status = ?, action_taken = ? WHERE id = ?').bind('Imported', action, anomalyId).run()
    }
    return json({ success: true })
  }

  throw new HttpError(404, 'Not found')
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    if (!url.pathname.startsWith('/api/')) {
      return env.ASSETS.fetch(request)
    }
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS })
    }
    try {
      return await handleApi(request, env, url)
    } catch (err) {
      if (err instanceof HttpError) {
        return json({ error: err.message }, err.status)
      }
      console.error('Unhandled API error:', err)
      return json({ error: 'Internal server error' }, 500)
    }
  }
}
