// @vitest-environment node

import assert from 'node:assert/strict'
import { setImmediate } from 'node:timers/promises'
import { afterEach, test, vi } from 'vitest'
import { clearAttachmentPaths, makeAttachmentLocator } from '../../src/client/attachmentSource'
import { readPlatformBalances, resetPlatformBalances, setPlatformBalanceStorage } from '../../src/client/balance'
import { readVersion, resetVersionSource } from '../../src/client/versionSource'
import { stubFetch, valueReply } from './helpers/fetch'

function pendingReads() {
  const replies: ((value: unknown) => void)[] = []
  const calls = stubFetch(
    () =>
      new Promise(resolve => {
        replies.push(value => {
          resolve(valueReply(value))
        })
      }),
  )
  return { calls, replies }
}

const file = { kind: 'file', attachmentId: 'shared', name: 'doc.txt' } as const
const version = (latest: string) => ({ ready: true, failed: false, checkedAt: 1, current: '1.0.0', latest })

test('a listener resetting balances prevents the rest of its old batch from observing the stale value', async () => {
  const { replies } = pendingReads()
  const stale = vi.fn()
  const fresh = vi.fn()
  const first = vi.fn(() => {
    resetPlatformBalances()
    readPlatformBalances(fresh)
  })
  readPlatformBalances(first)
  readPlatformBalances(stale)
  const value = { account: null, api: null }
  replies[0](value)
  await setImmediate()
  assert.equal(first.mock.calls.length, 1)
  assert.equal(stale.mock.calls.length, 0)
  assert.equal(fresh.mock.calls.length, 0)
  replies[1](value)
  await setImmediate()
  assert.deepEqual(fresh.mock.calls, [[value]])
  assert.equal(stale.mock.calls.length, 0)
})

afterEach(() => {
  clearAttachmentPaths()
  resetVersionSource()
  resetPlatformBalances()
  vi.unstubAllGlobals()
})

test('an attachment path belongs to the requesting session, including after a cache reset', async () => {
  const { calls, replies } = pendingReads()
  const a = makeAttachmentLocator('a')!
  const b = makeAttachmentLocator('b')!
  const old = a(file)
  clearAttachmentPaths()
  const current = a(file)
  replies[1]({ path: 'current' })
  assert.equal(await current, 'current')
  replies[0]({ path: 'superseded' })
  await old
  assert.equal(await a(file), 'current')
  const other = b(file)
  assert.deepEqual(
    calls.map(call => call.body.sessionId),
    ['a', 'a', 'b'],
  )
  replies[2]({ path: 'other' })
  assert.equal(await other, 'other')
  assert.equal(await a(file), 'current')
})

test.each([false, true])('a pre-reset version response cannot seed the new lifetime (failed: %s)', async failed => {
  const { calls, replies } = pendingReads()
  const old = readVersion()
  resetVersionSource()
  const current = readVersion()
  replies[0](failed ? {} : version('2.0.0'))
  await old
  const joined = readVersion()
  assert.equal(calls.length, 2)
  replies[1](version('3.0.0'))
  assert.deepEqual(await joined, await current)
  assert.equal((await readVersion())?.latest, '3.0.0')
})

test('a reset balance request cannot publish or remove the current listeners or write their storage', async () => {
  const { calls, replies } = pendingReads()
  const before = vi.fn()
  const after = vi.fn()
  const joined = vi.fn()
  setPlatformBalanceStorage(null)
  readPlatformBalances(before)
  resetPlatformBalances()
  const storage = { getItem: () => null, setItem: vi.fn(), removeItem: vi.fn() }
  setPlatformBalanceStorage(storage)
  readPlatformBalances(after)
  const value = { account: null, api: null }
  replies[0](value)
  await setImmediate()
  assert.equal(before.mock.calls.length, 0)
  assert.equal(after.mock.calls.length, 0)
  assert.equal(storage.setItem.mock.calls.length, 0)
  assert.equal(readPlatformBalances(joined), null)
  assert.equal(calls.length, 2)
  replies[1](value)
  await setImmediate()
  assert.deepEqual(after.mock.calls, [[value]])
  assert.deepEqual(joined.mock.calls, [[value]])
  assert.equal(storage.setItem.mock.calls.length, 1)
})
