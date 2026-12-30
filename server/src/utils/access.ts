import { Group } from '../models'
import { HttpError } from './http'

/**
 * Loads a group and checks that the user owns it or is listed as a member.
 * Returns 404 for missing groups and 403 for groups the user may not access.
 */
export async function assertGroupAccess(groupId: string, uid: string) {
  const group = await Group.findById(groupId)
  if (!group) {
    throw new HttpError(404, 'Group not found')
  }
  if (group.ownerUid !== uid && !group.members.includes(uid)) {
    throw new HttpError(403, 'You do not have access to this group')
  }
  return group
}
