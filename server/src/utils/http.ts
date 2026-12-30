import { NextFunction, Request, RequestHandler, Response } from 'express'

/** An error with an HTTP status code and a message safe to send to clients. */
export class HttpError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message)
    this.name = 'HttpError'
  }
}

/** Wraps an async route handler so rejected promises reach the error middleware. */
export const asyncHandler =
  <T extends Request = Request>(
    fn: (req: T, res: Response, next: NextFunction) => Promise<unknown>
  ): RequestHandler =>
  (req, res, next) => {
    Promise.resolve(fn(req as unknown as T, res, next)).catch(next)
  }
