import express, { Express } from 'express'
import cors from 'cors'
import { authMiddleware } from './middleware/auth'
import { errorHandler } from './middleware/error'
import { profileRouter } from './routes/profile'
import { groupsRouter } from './routes/groups'
import { expensesRouter } from './routes/expenses'
import { settlementsRouter } from './routes/settlements'
import { anomaliesRouter } from './routes/anomalies'
import { timelineRouter } from './routes/timeline'

/** Builds the Express app. Kept separate from listen() so tests can import it. */
export function createApp(): Express {
  const app = express()
  app.disable('x-powered-by')
  app.use(cors())
  app.use(express.json({ limit: '10mb' }))

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' })
  })

  // Every other /api route requires a valid Firebase token (or a mock token when enabled).
  app.use('/api', authMiddleware)
  app.use('/api', profileRouter)
  app.use('/api', groupsRouter)
  app.use('/api', expensesRouter)
  app.use('/api', settlementsRouter)
  app.use('/api', anomaliesRouter)
  app.use('/api', timelineRouter)

  app.use((_req, res) => {
    res.status(404).json({ error: 'Not found' })
  })
  app.use(errorHandler)

  return app
}
