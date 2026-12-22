import { useEffect, useState } from 'react'
import { isNewerRelease } from '../shared/version'
import { VERSION_ROUTE } from './apiRoutes'
import { PLUGIN_VERSION } from './meta'
import { postRoute } from './route'
import { asRecord } from './services'

const CACHE_TTL_MS = 60 * 60 * 1000

const RETRY_MS = 30_000

const RETRY_MAX = 5

interface VersionRead {
  ready: boolean
  failed: boolean
  checkedAt: number
  current: string | null
  updateAvailable: boolean | null
  latest?: string
}

function versionOf(value: unknown): VersionRead | null {
  const data = asRecord(value)
  if (data === null || Array.isArray(data)) return null
  if (typeof data.ready !== 'boolean' || typeof data.failed !== 'boolean' || typeof data.checkedAt !== 'number') return null
  const current = typeof data.current === 'string' ? data.current : null
  const latest = typeof data.latest === 'string' && data.latest !== '' ? data.latest : undefined
  return {
    ready: data.ready,
    failed: data.failed,
    checkedAt: data.checkedAt,
    current,
    ...(typeof data.updateAvailable === 'boolean' ? { updateAvailable: data.updateAvailable } : { updateAvailable: latest !== undefined && current !== null ? isNewerRelease(latest, current) : null }),
    ...(latest === undefined ? {} : { latest }),
  }
}

interface VersionCache {
  cached?: { at: number; read: VersionRead | null }
  inflight?: Promise<VersionRead | null>
}

let cache: VersionCache = {}

function ttlOf(read: VersionRead | null): number {
  return read?.ready === true ? CACHE_TTL_MS : RETRY_MS
}

export async function readVersion(): Promise<VersionRead | null> {
  const owner = cache
  const cached = owner.cached
  if (cached !== undefined && Date.now() - cached.at < ttlOf(cached.read)) return cached.read
  if (owner.inflight !== undefined) return owner.inflight
  const settle = (read: VersionRead | null): VersionRead | null => {
    owner.cached = { at: Date.now(), read }
    owner.inflight = undefined
    return read
  }
  return (owner.inflight = postRoute(VERSION_ROUTE, {}, versionOf, { label: 'version' }).then(settle, () => settle(null)))
}

export function resetVersionSource(): void {
  cache = {}
}

export function useNewerVersion(): string | null {
  const [latest, setLatest] = useState<string | null>(null)
  useEffect(() => {
    if (PLUGIN_VERSION.includes('-dev')) return
    let on = true
    let timer: ReturnType<typeof setTimeout> | null = null
    let attempts = 0
    const read = (): void => {
      void readVersion().then(entry => {
        if (!on) return
        if (entry?.ready === true && entry.latest !== undefined) {
          if (entry.updateAvailable === true || (entry.updateAvailable === null && isNewerRelease(entry.latest, PLUGIN_VERSION))) setLatest(entry.latest)
          return
        }
        attempts++
        if (attempts >= RETRY_MAX) return
        timer = setTimeout(read, RETRY_MS)
      })
    }
    read()
    return () => {
      on = false
      if (timer !== null) clearTimeout(timer)
    }
  }, [])
  return latest
}
