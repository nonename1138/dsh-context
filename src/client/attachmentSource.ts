import type { AttachmentRef } from '../shared/attachment'
import { ATTACHMENT_ROUTE } from './apiRoutes'
import { previewAddressOf } from './fileActivity'
import { trimRetentionMap } from './retention'
import { postRouteQuietly } from './route'
import { asRecord, openResourceVia, type AttachmentLocator, type AttachmentOpener, type ClientCtx } from './services'

let paths = new Map<string, string>()

export function clearAttachmentPaths(): void {
  paths = new Map()
}

export function pathOfValue(value: unknown): string | null {
  const data = asRecord(value)
  return data !== null && typeof data.path === 'string' && data.path !== '' ? data.path : null
}

export function makeAttachmentLocator(sessionId: string | undefined): AttachmentLocator | undefined {
  if (typeof sessionId !== 'string' || sessionId === '') return undefined
  const prefix = `${String(sessionId.length)}:${sessionId}`
  return async (attachment: AttachmentRef) => {
    const owner = paths
    const key = prefix + attachment.attachmentId
    const cached = owner.get(key)
    if (cached !== undefined) return cached
    const path = await postRouteQuietly(ATTACHMENT_ROUTE, { sessionId, attachmentId: attachment.attachmentId }, pathOfValue)
    if (path === null || paths !== owner) return null
    owner.set(key, path)
    trimRetentionMap(owner, 'attachmentPaths')
    return path
  }
}

export function makeAttachmentOpener(ctx: ClientCtx, sessionId: string | undefined, workspace: string | undefined): AttachmentOpener | undefined {
  const locate = makeAttachmentLocator(sessionId)
  const openPreview = openResourceVia(ctx)
  if (locate === undefined || openPreview === undefined) return undefined
  return async (attachment: AttachmentRef) => {
    const path = await locate(attachment)
    if (path === null) return false
    const address = previewAddressOf(path, 'text', false, sessionId, workspace)
    return address !== undefined && openPreview(address)
  }
}
