import assert from 'node:assert/strict'
import { test } from 'vitest'
import { monthGridOf, shiftMonthKey } from '../../src/shared/days'

test('a Saturday month-end keeps the trailing blank navigation week', () => {
  for (const [month, count, final] of [
    ['2026-02', 5, 28],
    ['2026-10', 6, 31],
    ['2026-08', 6, 31],
  ] as const) {
    const grid = monthGridOf(month)
    assert.ok(grid)
    assert.equal(grid.length, count)
    assert.ok(grid.every(week => week.length === 7))
    assert.equal(
      grid.at(-1)?.every(cell => cell === null),
      month !== '2026-08',
    )
    assert.deepEqual(
      grid.flat().filter(Boolean),
      Array.from({ length: final }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`),
    )
  }
  assert.deepEqual(monthGridOf('1969-12'), [Array<string | null>(7).fill(null)])
  assert.equal(monthGridOf('0099-12'), null)
})

test('invalid month offsets cannot produce malformed keys', () => {
  for (const delta of [Number.NaN, 0.5, Number.POSITIVE_INFINITY]) assert.equal(shiftMonthKey('2026-10', delta), null)
})
