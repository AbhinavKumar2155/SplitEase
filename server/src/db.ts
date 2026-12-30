import mongoose from 'mongoose'
import dotenv from 'dotenv'

dotenv.config()

const DEFAULT_MONGODB_URI = 'mongodb://127.0.0.1:27017/splitease'

/** Connects Mongoose to MongoDB. Pass a URI in tests; otherwise reads MONGODB_URI. */
export async function connectDb(uri: string = process.env.MONGODB_URI || DEFAULT_MONGODB_URI) {
  if (mongoose.connection.readyState === 1) {
    return mongoose.connection
  }
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10000 })
  return mongoose.connection
}

export async function disconnectDb(): Promise<void> {
  await mongoose.disconnect()
}

export function isDbConnected(): boolean {
  return mongoose.connection.readyState === 1
}
