import dotenv from 'dotenv'
import { createApp } from './app'
import { connectDb } from './db'

dotenv.config()

const PORT = Number(process.env.PORT) || 5000

async function start(): Promise<void> {
  await connectDb()
  createApp().listen(PORT, () => {
    console.log(`SplitEase API running on port ${PORT}`)
  })
}

start().catch((err) => {
  console.error('Failed to start the server:', err instanceof Error ? err.message : err)
  process.exit(1)
})
