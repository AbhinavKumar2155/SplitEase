import { Request, Response, NextFunction } from 'express'
import jwt from 'jsonwebtoken'
import jwksClient from 'jwks-rsa'

// Google public certificates used to validate Firebase ID tokens.
const jwks = jwksClient({
  jwksUri: 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'
})

const getKey = (
  header: { kid?: string },
  callback: (err: Error | null, key?: string) => void
): void => {
  jwks.getSigningKey(header.kid, (err, key) => {
    if (err) {
      callback(err)
      return
    }
    callback(null, key?.getPublicKey())
  })
}

export interface AuthenticatedRequest extends Request {
  user?: {
    uid: string
    email?: string
  }
}

/**
 * Mock tokens (`Bearer mock-token-<uid>`) are accepted only when
 * ALLOW_MOCK_AUTH=true. Production must use Firebase ID tokens.
 */
export const authMiddleware = (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  const authHeader = req.headers.authorization
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Unauthorized: Missing token' })
    return
  }

  const token = authHeader.slice('Bearer '.length).trim()
  if (!token) {
    res.status(401).json({ error: 'Unauthorized: Missing token' })
    return
  }

  if (token.startsWith('mock-token-')) {
    if (process.env.ALLOW_MOCK_AUTH !== 'true') {
      res.status(401).json({ error: 'Unauthorized: Mock tokens are disabled' })
      return
    }
    const uid = token.slice('mock-token-'.length).trim()
    if (!uid) {
      res.status(401).json({ error: 'Unauthorized: Invalid token' })
      return
    }
    req.user = { uid }
    next()
    return
  }

  const projectId = process.env.FIREBASE_PROJECT_ID

  jwt.verify(
    token,
    getKey,
    {
      algorithms: ['RS256'],
      audience: projectId || undefined,
      issuer: projectId ? `https://securetoken.google.com/${projectId}` : undefined
    },
    (err, decoded) => {
      if (err) {
        console.error('Authentication token verification failed:', err.message)
        res.status(401).json({ error: 'Unauthorized: Invalid token session' })
        return
      }
      const payload = decoded as jwt.JwtPayload
      if (!payload.sub) {
        res.status(401).json({ error: 'Unauthorized: Invalid token session' })
        return
      }
      req.user = {
        uid: payload.sub,
        email: typeof payload.email === 'string' ? payload.email : undefined
      }
      next()
    }
  )
}
