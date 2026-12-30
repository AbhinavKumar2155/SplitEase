# Scope & Database Schema

## Anomaly Log

The core requirement of `SplitEase` is robust ingestion of user-uploaded expense CSVs. Because user data is messy, the app runs anomaly detection during parsing.

Every problem found in the CSV is logged and either handled automatically or presented to the user for review.

| CSV Problem | How Handled | Action Taken |
| :--- | :--- | :--- |
| **Missing Amount** | Automatic | The row is flagged as an anomaly, assigned an amount of `0.00`, and marked `Requires Review`. |
| **Negative Amount** | Automatic | Converted to its absolute (positive) value. Logged in the anomaly report as `Absolute Value Applied`. |
| **Missing Currency** | Automatic | Defaults to `USD`. Logged as `Defaulted to USD`. |
| **Unrecognized Split Type** | Automatic | Defaults to `equal`. Logged as `Defaulted to Equal`. |
| **Malformed Date** | Automatic | Falls back to the current system date. Logged as `Defaulted to Current Date`. |
| **Missing Payer Name** | Manual | The row is imported but flagged in the dashboard. The user must assign the payer in the UI before settlement calculation. |

## Database (MongoDB)

The backend uses **MongoDB** with **Mongoose** (`server/src/models/index.ts`). Every collection uses the application's own string id as MongoDB `_id`, so API ids are stable and create/update is one upsert.

### 1. `users`
- `_id` — Firebase uid (or mock uid)
- `firstName`, `lastName`, `email`, `phone`, `avatar`

### 2. `groups`
- `_id` — group id
- `name`, `members` (array of member identifiers), `icon`, `description`, `currency`
- `ownerUid` (indexed) — owning user's uid

### 3. `expenses`
- `_id`, `groupId` (indexed), `description`, `amount`, `paidBy`, `splitType`, `date`, `category`, `currency`, `exchangeRate`, `isAnomaly`, `importId`
- Index: `{ groupId: 1, date: -1 }` for listing group expenses newest first

### 4. `auditlogs`
- `_id`, `entityId` (group or expense id, indexed), `action`, `userUid`, `timestamp`, `details`

### 5. `settlements`
- `_id`, `groupId` (indexed), `paidBy`, `paidTo`, `amount`, `method`, `status`, `date`

### 6. `groupmemberships`
- `_id` = `<groupId>:<userUid>`, `groupId` (indexed), `userUid`, `joinedAt`, `leftAt`
- Upserted per group and user, so a member has one membership record

### 7. `expensesplits`
- `_id`, `expenseId` (indexed), `userUid`, `amount`, `type`
- Read by the timeline feature; no public API creates splits yet (a known limitation)

### 8. `importreports`
- `_id`, `groupId` (indexed), `date`, `rowsImported`, `issuesFixed`, `status`

### 9. `anomalies`
- `_id`, `importId` (indexed), `rowNumber`, `issueType`, `originalValue`, `actionTaken`, `finalStatus`

### Referential behaviour

MongoDB does not enforce foreign keys. Group-scoped routes call `assertGroupAccess` before reading or writing, and `DELETE /api/groups/:id` removes the group's expenses, splits, import reports, anomalies, settlements, memberships, and audit logs in application code. See [DECISIONS.md](DECISIONS.md).
