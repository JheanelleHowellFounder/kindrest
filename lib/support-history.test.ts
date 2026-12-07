/**
 * What her history should mean today.
 *
 * These exist because the only way to check the cooldowns used to be to wait
 * a fortnight — and waiting is how the permanent soft no survived unnoticed.
 */
import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import { historyFrom } from './support-history'

const ZONE = 'America/New_York'
const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString()
const row = (support_id: string, action: string, days: number) =>
  ({ support_id, action, created_at: daysAgo(days) })

describe('the unspoken no expires rather than retiring the row', () => {
  test('three unopened shows is a soft no', () => {
    const h = historyFrom([row('a', 'shown', 2), row('a', 'shown', 9), row('a', 'shown', 16)], ZONE)
    assert.ok(h.softNo.has('a'))
  })

  test('two is not enough', () => {
    const h = historyFrom([row('a', 'shown', 9), row('a', 'shown', 16)], ZONE)
    assert.equal(h.softNo.has('a'), false)
  })

  test('opening it once clears the soft no, however many times it was shown', () => {
    const h = historyFrom(
      [row('a', 'shown', 2), row('a', 'shown', 9), row('a', 'shown', 16), row('a', 'opened', 16)],
      ZONE,
    )
    assert.equal(h.softNo.has('a'), false)
  })

  test('after sixty quiet days the row comes round again', () => {
    // The whole point. Three unopened shows last spring must not mean this
    // signal is dead for her forever.
    const h = historyFrom([row('a', 'shown', 61), row('a', 'shown', 68), row('a', 'shown', 75)], ZONE)
    assert.equal(h.softNo.has('a'), false, 'a soft no from two months ago is still being honoured')
  })

  test('one recent show inside the window keeps it honoured', () => {
    const h = historyFrom([row('a', 'shown', 59), row('a', 'shown', 68), row('a', 'shown', 75)], ZONE)
    assert.ok(h.softNo.has('a'), 'shown 59 days ago should still count as recent')
  })

  test('a dismissal is still forever', () => {
    // She said no out loud. That one is not a cooldown.
    const h = historyFrom([row('a', 'dismissed', 400)], ZONE)
    assert.ok(h.dismissed.has('a'))
  })
})

describe('the cooldowns', () => {
  test('opened inside fourteen days is cooling', () => {
    assert.ok(historyFrom([row('a', 'opened', 13)], ZONE).cooling.has('a'))
  })

  test('opened longer ago is not', () => {
    assert.equal(historyFrom([row('a', 'opened', 15)], ZONE).cooling.has('a'), false)
  })

  test('shown inside five days is cooling', () => {
    assert.ok(historyFrom([row('a', 'shown', 4)], ZONE).cooling.has('a'))
  })

  test('shown longer ago is not', () => {
    assert.equal(historyFrom([row('a', 'shown', 6)], ZONE).cooling.has('a'), false)
  })

  test('shown today is shown today', () => {
    assert.ok(historyFrom([row('a', 'shown', 0)], ZONE).shownToday)
    assert.equal(historyFrom([row('a', 'shown', 1)], ZONE).shownToday, false)
  })

  test('no history at all means nothing is held against her', () => {
    const h = historyFrom([], ZONE)
    assert.equal(h.shownToday, false)
    assert.equal(h.cooling.size, 0)
    assert.equal(h.softNo.size, 0)
    assert.equal(h.dismissed.size, 0)
  })
})
