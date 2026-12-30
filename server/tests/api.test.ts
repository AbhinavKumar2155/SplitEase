import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import request from 'supertest'
import mongoose from 'mongoose'
import { MongoMemoryServer } from 'mongodb-memory-server'
import { createApp } from '../src/app'
import { connectDb, disconnectDb } from '../src/db'
import { ExpenseSplit } from '../src/models'

process.env.ALLOW_MOCK_AUTH = 'true'

let mongo: MongoMemoryServer
const app = createApp()

const auth = (uid: string) => ({ Authorization: `Bearer mock-token-${uid}` })

const groupBody = (id = 'group-1') => ({
  id,
  name: 'Goa Trip',
  members: ['alice', 'bob'],
  icon: 'plane',
  description: 'Trip expenses',
  currency: 'INR'
})

const expenseBody = (overrides: Record<string, unknown> = {}) => ({
  id: 'exp-1',
  groupId: 'group-1',
  description: 'Dinner',
  amount: 1200,
  paidBy: 'alice',
  splitType: 'equal',
  date: '2026-12-20',
  category: 'food',
  currency: 'INR',
  exchangeRate: 1,
  ...overrides
})

async function createGroup(uid = 'alice', id = 'group-1') {
  const res = await request(app).post('/api/groups').set(auth(uid)).send(groupBody(id))
  expect(res.status).toBe(200)
}

beforeAll(async () => {
  mongo = await MongoMemoryServer.create({ binary: { version: '8.3.16' } })
  await connectDb(mongo.getUri())
})

afterAll(async () => {
  await disconnectDb()
  await mongo.stop()
})

beforeEach(async () => {
  const collections = Object.values(mongoose.connection.collections)
  await Promise.all(collections.map((collection) => collection.deleteMany({})))
})

describe('health and authentication', () => {
  it('reports health without a token', async () => {
    const res = await request(app).get('/api/health')
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ status: 'ok' })
  })

  it('rejects a request without a token', async () => {
    const res = await request(app).get('/api/groups')
    expect(res.status).toBe(401)
  })

  it('rejects mock tokens unless ALLOW_MOCK_AUTH is true', async () => {
    process.env.ALLOW_MOCK_AUTH = 'false'
    const res = await request(app).get('/api/groups').set(auth('alice'))
    process.env.ALLOW_MOCK_AUTH = 'true'
    expect(res.status).toBe(401)
  })

  it('returns JSON 404 for unknown routes and 400 for bad JSON', async () => {
    const notFound = await request(app).get('/api/does-not-exist').set(auth('alice'))
    expect(notFound.status).toBe(404)
    expect(notFound.body).toEqual({ error: 'Not found' })

    const badJson = await request(app)
      .post('/api/groups')
      .set(auth('alice'))
      .set('Content-Type', 'application/json')
      .send('{"name":')
    expect(badJson.status).toBe(400)
    expect(badJson.body.error).toBe('Invalid JSON body')
  })
})

describe('profile', () => {
  it('creates, reads, and updates the signed-in profile', async () => {
    const create = await request(app)
      .post('/api/auth/register-profile')
      .set(auth('alice'))
      .send({ firstName: 'Alice', lastName: 'Sharma', email: 'alice@example.com', phone: '123' })
    expect(create.status).toBe(200)

    const read = await request(app).get('/api/users/profile').set(auth('alice'))
    expect(read.status).toBe(200)
    expect(read.body).toMatchObject({ uid: 'alice', firstName: 'Alice', email: 'alice@example.com' })

    await request(app)
      .post('/api/auth/register-profile')
      .set(auth('alice'))
      .send({ firstName: '', email: 'new@example.com' })
    const updated = await request(app).get('/api/users/profile').set(auth('alice'))
    expect(updated.body.firstName).toBe('Alice')
    expect(updated.body.email).toBe('new@example.com')
  })

  it('returns 404 for an unknown profile and 400 for a bad field', async () => {
    const missing = await request(app).get('/api/users/profile').set(auth('nobody'))
    expect(missing.status).toBe(404)

    const bad = await request(app)
      .post('/api/auth/register-profile')
      .set(auth('alice'))
      .send({ firstName: 42 })
    expect(bad.status).toBe(400)
  })
})

describe('groups', () => {
  it('validates input and creates, lists, and updates a group', async () => {
    const invalid = await request(app).post('/api/groups').set(auth('alice')).send({ id: 'g1' })
    expect(invalid.status).toBe(400)

    await createGroup()

    const list = await request(app).get('/api/groups').set(auth('alice'))
    expect(list.status).toBe(200)
    expect(list.body).toHaveLength(1)
    expect(list.body[0]).toMatchObject({
      id: 'group-1',
      name: 'Goa Trip',
      members: ['alice', 'bob'],
      ownerUid: 'alice',
      currency: 'INR'
    })

    const update = await request(app)
      .post('/api/groups')
      .set(auth('alice'))
      .send({ ...groupBody(), name: 'Goa Trip 2027' })
    expect(update.status).toBe(200)
    const after = await request(app).get('/api/groups').set(auth('alice'))
    expect(after.body[0].name).toBe('Goa Trip 2027')
  })

  it('blocks access for another user', async () => {
    await createGroup('alice')
    const list = await request(app).get('/api/groups').set(auth('bob'))
    expect(list.body).toEqual([])

    // 'bob' is listed in members, so he can read group data but cannot own or delete it.
    const memberRead = await request(app).get('/api/expenses?groupId=group-1').set(auth('bob'))
    expect(memberRead.status).toBe(200)
    const memberDelete = await request(app).delete('/api/groups/group-1').set(auth('bob'))
    expect(memberDelete.status).toBe(403)

    // 'mallory' is not a member and owns nothing.
    const overwrite = await request(app).post('/api/groups').set(auth('mallory')).send(groupBody())
    expect(overwrite.status).toBe(403)
    const del = await request(app).delete('/api/groups/group-1').set(auth('mallory'))
    expect(del.status).toBe(403)
    const expenses = await request(app).get('/api/expenses?groupId=group-1').set(auth('mallory'))
    expect(expenses.status).toBe(403)
  })

  it('deletes a group and its dependent records', async () => {
    await createGroup('alice')
    await request(app).post('/api/expenses').set(auth('alice')).send(expenseBody())
    await request(app)
      .post('/api/settlements')
      .set(auth('alice'))
      .send({ id: 'set-1', groupId: 'group-1', paidBy: 'bob', paidTo: 'alice', amount: 500, method: 'upi' })
    await request(app)
      .post('/api/groups/group-1/members')
      .set(auth('alice'))
      .send({ userUid: 'alice', joinedAt: '2026-12-01T00:00:00.000Z', leftAt: null })

    const del = await request(app).delete('/api/groups/group-1').set(auth('alice'))
    expect(del.status).toBe(200)

    const groups = await request(app).get('/api/groups').set(auth('alice'))
    expect(groups.body).toEqual([])
    const expenses = await request(app).get('/api/expenses?groupId=group-1').set(auth('alice'))
    expect(expenses.status).toBe(404)
  })
})

describe('expenses', () => {
  beforeEach(async () => {
    await createGroup('alice')
  })

  it('validates required fields', async () => {
    const noDescription = await request(app)
      .post('/api/expenses')
      .set(auth('alice'))
      .send(expenseBody({ description: '' }))
    expect(noDescription.status).toBe(400)

    const badAmount = await request(app)
      .post('/api/expenses')
      .set(auth('alice'))
      .send(expenseBody({ amount: '1200' }))
    expect(badAmount.status).toBe(400)

    const unknownGroup = await request(app)
      .post('/api/expenses')
      .set(auth('alice'))
      .send(expenseBody({ groupId: 'nope' }))
    expect(unknownGroup.status).toBe(404)
  })

  it('creates, flags duplicates, lists, and deletes expenses', async () => {
    const first = await request(app).post('/api/expenses').set(auth('alice')).send(expenseBody())
    expect(first.status).toBe(200)
    expect(first.body).toMatchObject({ success: true, id: 'exp-1', isAnomaly: false })

    const duplicate = await request(app)
      .post('/api/expenses')
      .set(auth('alice'))
      .send(expenseBody({ id: 'exp-2', description: 'Dinner again', date: '2026-12-21' }))
    expect(duplicate.body.isAnomaly).toBe(true)

    const list = await request(app).get('/api/expenses?groupId=group-1').set(auth('alice'))
    expect(list.status).toBe(200)
    expect(list.body).toHaveLength(2)
    expect(list.body[0]).toMatchObject({
      id: 'exp-2',
      groupId: 'group-1',
      amount: 1200,
      paidBy: 'alice',
      isAnomaly: true
    })

    const missingQuery = await request(app).get('/api/expenses').set(auth('alice'))
    expect(missingQuery.status).toBe(400)

    const del = await request(app).delete('/api/expenses/exp-1').set(auth('alice'))
    expect(del.status).toBe(200)
    const after = await request(app).get('/api/expenses?groupId=group-1').set(auth('alice'))
    expect(after.body).toHaveLength(1)

    const notFound = await request(app).delete('/api/expenses/exp-1').set(auth('alice'))
    expect(notFound.status).toBe(404)
  })
})

describe('bulk import and anomalies', () => {
  beforeEach(async () => {
    await createGroup('alice')
  })

  it('imports expenses, report, and anomalies, then serves dashboards', async () => {
    const bulk = await request(app)
      .post('/api/expenses/bulk')
      .set(auth('alice'))
      .send({
        groupId: 'group-1',
        expenses: [
          expenseBody({ id: 'b-1', description: 'Cab' }),
          expenseBody({ id: 'b-2', description: 'Hotel', amount: 5000 })
        ],
        report: {
          id: 'rep-1',
          date: '2026-12-22T10:00:00.000Z',
          rowsImported: 2,
          issuesFixed: 1,
          status: 'Partial Success'
        },
        anomalies: [
          {
            rowNumber: 3,
            issueType: 'Missing Currency',
            actionTaken: 'Assigned USD',
            finalStatus: 'Imported'
          }
        ]
      })
    expect(bulk.status).toBe(200)
    expect(bulk.body).toEqual({ success: true, count: 2 })

    const imports = await request(app).get('/api/imports?groupId=group-1').set(auth('alice'))
    expect(imports.status).toBe(200)
    expect(imports.body).toHaveLength(1)
    expect(imports.body[0]).toMatchObject({
      id: 'rep-1',
      group_id: 'group-1',
      rows_imported: 2,
      issues_fixed: 1,
      status: 'Partial Success'
    })

    const dashboard = await request(app)
      .get('/api/anomalies/dashboard?groupId=group-1')
      .set(auth('alice'))
    expect(dashboard.status).toBe(200)
    expect(dashboard.body.summaryStats.total).toBe(1)
    expect(dashboard.body.anomaliesList[0]).toMatchObject({
      expenseDescription: 'Unknown',
      issueType: 'Missing Currency',
      status: 'Resolved'
    })
    expect(dashboard.body.insights.length).toBeGreaterThan(0)
  })

  it('rejects a malformed bulk request', async () => {
    const res = await request(app)
      .post('/api/expenses/bulk')
      .set(auth('alice'))
      .send({ groupId: 'group-1', expenses: [{ id: 'x', description: 'No amount' }] })
    expect(res.status).toBe(400)
  })

  it('resolves live negative and zero amount anomalies', async () => {
    await request(app)
      .post('/api/expenses')
      .set(auth('alice'))
      .send(expenseBody({ id: 'neg-1', description: 'Refund error', amount: -100 }))
    await request(app)
      .post('/api/expenses')
      .set(auth('alice'))
      .send(expenseBody({ id: 'zero-1', description: 'Free item', amount: 0 }))

    const dashboard = await request(app)
      .get('/api/anomalies/dashboard?groupId=group-1')
      .set(auth('alice'))
    expect(dashboard.body.summaryStats.total).toBe(2)
    const ids = dashboard.body.anomaliesList.map((a: { id: string }) => a.id)
    expect(ids).toContain('live-neg-neg-1')
    expect(ids).toContain('live-zero-zero-1')

    const refund = await request(app)
      .post('/api/anomalies/resolve')
      .set(auth('alice'))
      .send({ anomalyId: 'live-neg-neg-1', action: 'Mark As Refund' })
    expect(refund.status).toBe(200)

    const remove = await request(app)
      .post('/api/anomalies/resolve')
      .set(auth('alice'))
      .send({ anomalyId: 'live-zero-zero-1', action: 'Remove' })
    expect(remove.status).toBe(200)

    const list = await request(app).get('/api/expenses?groupId=group-1').set(auth('alice'))
    expect(list.body).toHaveLength(1)
    expect(list.body[0]).toMatchObject({ id: 'neg-1', amount: 100 })

    const unsupported = await request(app)
      .post('/api/anomalies/resolve')
      .set(auth('alice'))
      .send({ anomalyId: 'live-neg-neg-1', action: 'Do a backflip' })
    expect(unsupported.status).toBe(400)
  })
})

describe('settlements, members, and timeline', () => {
  beforeEach(async () => {
    await createGroup('alice')
  })

  it('validates and records settlements', async () => {
    const invalid = await request(app)
      .post('/api/settlements')
      .set(auth('alice'))
      .send({ id: 's-1', groupId: 'group-1', paidBy: 'bob', paidTo: 'alice', amount: 0 })
    expect(invalid.status).toBe(400)

    const created = await request(app)
      .post('/api/settlements')
      .set(auth('alice'))
      .send({ id: 's-1', groupId: 'group-1', paidBy: 'bob', paidTo: 'alice', amount: 500, method: 'upi' })
    expect(created.status).toBe(200)

    const list = await request(app).get('/api/settlements?groupId=group-1').set(auth('alice'))
    expect(list.body).toHaveLength(1)
    expect(list.body[0]).toMatchObject({
      id: 's-1',
      group_id: 'group-1',
      paid_by: 'bob',
      paid_to: 'alice',
      amount: 500,
      status: 'COMPLETED'
    })
  })

  it('upserts membership dates and returns the timeline', async () => {
    const first = await request(app)
      .post('/api/groups/group-1/members')
      .set(auth('alice'))
      .send({ userUid: 'alice', joinedAt: '2026-12-01T00:00:00.000Z', leftAt: null })
    expect(first.status).toBe(200)
    const second = await request(app)
      .post('/api/groups/group-1/members')
      .set(auth('alice'))
      .send({ userUid: 'alice', joinedAt: '2026-12-01T00:00:00.000Z', leftAt: '2026-12-28T00:00:00.000Z' })
    expect(second.status).toBe(200)

    const timeline = await request(app).get('/api/groups/group-1/timeline').set(auth('alice'))
    expect(timeline.status).toBe(200)
    expect(timeline.body.memberships).toHaveLength(1)
    expect(timeline.body.memberships[0]).toMatchObject({
      group_id: 'group-1',
      user_uid: 'alice',
      left_at: '2026-12-28T00:00:00.000Z'
    })
  })

  it('detects a member-date conflict and recalculates splits', async () => {
    await request(app)
      .post('/api/expenses')
      .set(auth('alice'))
      .send(expenseBody({ id: 'rent-1', description: 'Rent', amount: 3000, date: '2026-12-10T00:00:00.000Z' }))
    await request(app)
      .post('/api/groups/group-1/members')
      .set(auth('alice'))
      .send({ userUid: 'bob', joinedAt: '2026-12-20T00:00:00.000Z', leftAt: null })
    await ExpenseSplit.create([
      { _id: 'split-1', expenseId: 'rent-1', userUid: 'alice', amount: 1500, type: 'equal' },
      { _id: 'split-2', expenseId: 'rent-1', userUid: 'bob', amount: 1500, type: 'equal' }
    ])

    const timeline = await request(app).get('/api/groups/group-1/timeline').set(auth('alice'))
    expect(timeline.body.conflicts).toHaveLength(1)
    expect(timeline.body.conflicts[0]).toMatchObject({
      issue: 'Member joined after expense date',
      member: 'bob',
      splitId: 'split-2'
    })
    expect(timeline.body.prorated).toHaveLength(1)

    const resolve = await request(app)
      .post('/api/groups/group-1/timeline/resolve')
      .set(auth('alice'))
      .send({ splitId: 'split-2', expenseId: 'rent-1', action: 'Recalculate Split' })
    expect(resolve.status).toBe(200)

    const remaining = await ExpenseSplit.find({ expenseId: 'rent-1' })
    expect(remaining).toHaveLength(1)
    expect(remaining[0].amount).toBe(3000)
  })

  it('rejects unsupported timeline actions and unknown expenses', async () => {
    const unknown = await request(app)
      .post('/api/groups/group-1/timeline/resolve')
      .set(auth('alice'))
      .send({ splitId: 'split-2', expenseId: 'missing', action: 'Exclude Member' })
    expect(unknown.status).toBe(404)

    await request(app).post('/api/expenses').set(auth('alice')).send(expenseBody({ id: 'e-1' }))
    const badAction = await request(app)
      .post('/api/groups/group-1/timeline/resolve')
      .set(auth('alice'))
      .send({ splitId: 'split-2', expenseId: 'e-1', action: 'Explode' })
    expect(badAction.status).toBe(400)
  })
})
