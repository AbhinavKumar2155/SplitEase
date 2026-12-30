import { Router } from 'express'
import { User } from '../models'
import { AuthenticatedRequest } from '../middleware/auth'
import { asyncHandler, HttpError } from '../utils/http'
import { optionalString } from '../utils/validation'

export const profileRouter = Router()

const PROFILE_FIELDS = ['firstName', 'lastName', 'email', 'phone', 'avatar'] as const

// Register or update the signed-in user's profile.
profileRouter.post(
  '/auth/register-profile',
  asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const uid = req.user?.uid
    if (!uid) throw new HttpError(401, 'Unauthorized')

    const updates: Record<string, string> = {}
    for (const field of PROFILE_FIELDS) {
      const value = optionalString(req.body?.[field], field, 255)
      if (value !== undefined && value !== '') {
        updates[field] = value
      }
    }

    const update =
      Object.keys(updates).length > 0
        ? { $set: updates, $setOnInsert: { _id: uid } }
        : { $setOnInsert: { _id: uid } }

    await User.findOneAndUpdate({ _id: uid }, update, {
      upsert: true,
      new: true,
      setDefaultsOnInsert: true
    })

    res.json({ success: true, uid })
  })
)

// Fetch the signed-in user's profile.
profileRouter.get(
  '/users/profile',
  asyncHandler<AuthenticatedRequest>(async (req, res) => {
    const uid = req.user?.uid
    if (!uid) throw new HttpError(401, 'Unauthorized')

    const user = await User.findById(uid)
    if (!user) throw new HttpError(404, 'Profile not found')

    res.json({
      uid: user._id,
      firstName: user.firstName,
      lastName: user.lastName,
      email: user.email,
      phone: user.phone,
      avatar: user.avatar
    })
  })
)
