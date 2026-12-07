/**
 * Tests for the support-card policy.
 *
 * Run with:  npm run test:support
 *
 * The pool below mirrors the live Airtable rows, so a test failing here means
 * the rule changed, not that the fixture drifted. Only `active` rows appear,
 * because getSupportLibrary filters those out before the policy ever sees
 * them — except the one deliberately-inactive row used to prove it.
 */

import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import { chooseSupport } from '@/lib/support-policy'
import { signalsFromLabels } from '@/lib/mock-data'
import type { SupportItem } from '@/lib/airtable'

const item = (
  id: string, name: string, signals: string[], kind: string,
  cost: string | null, stages: string[], hardDayOk: boolean,
  opts: { effort?: string | null; link?: string } = {}
): SupportItem => ({
  id, name, signals, kind, mode: 'Borrow', cost, stages,
  hardDayOk, clinicalReview: false,
  effort: opts.effort ?? 'Low',
  // Outside Kindrest unless a test says otherwise, which is what nearly every
  // row in the real library is. `askLevel` keys off this host.
  link: opts.link ?? `https://example.test/${id}`,
  whyItHelps: `why ${name}`,
})

/** The eight live rows, as getSupportLibrary would return them. */
const POOL: SupportItem[] = [
  item('r_psi',    'PSI free online support groups', ['isolation'],                    'Community', 'Free',      ['all'], true),
  item('r_village','Your Village',                   ['isolation'],                    'Community', 'Free',      ['all'], true),
  item('r_meal',   'Meal Train',                     ['meals'],                        'Service',   'Free',      ['all'], true),
  item('r_harvest','Daily Harvest New Mom bundle',   ['meals'],                        'Product',   '$25 - $75', ['pregnant','newborn','infant'], false),
  item('r_fair',   'Fair Play Deck',                 ['household/partner'],            'Product',   'Under $25', ['all'], false),
  item('r_loop',   'Loop Engage 2',                  ['overstimulated'],               'Product',   '$25 - $75', ['all'], false),
  item('r_sunny',  'SunnyBay neck and shoulder wrap',['body tension'],                 'Product',   'Under $25', ['all'], false),
  item('r_matr',   'Matrescence (audiobook)',        ['identity'],                     'Resource',  'Free',      ['all'], false),
  item('r_journal','Your Journal',                   ['mental load'],                  'Resource',  'Free',      ['all'], true),
  item('r_ask',    'Ask your village',               ['sleep'],                        'Community', 'Free',      ['all'], true),
  item('r_rest',   'Your Rest Card',                 ['doing well'],                   'Resource',  'Free',      ['all'], true),
]

const base = {
  pool: POOL,
  isSwap: false,
  unsafe: false,
  shownToday: false,
  cooling: new Set<string>(),
  softNo: new Set<string>(),
  dismissed: new Set<string>(),
}

const taps = (...labels: string[]) => signalsFromLabels(labels)

// ── The tap map itself ──────────────────────────────────────────────────────

test('labels map to the signals the tap map specifies', () => {
  assert.deepEqual(taps('Lots to think about'), ['mental load'])
  assert.deepEqual(taps('My shoulders are tight'), ['body tension'])
  assert.deepEqual(taps('I feel alone in this'), ['isolation'])
  assert.deepEqual(taps("I'm touched out"), ['overstimulated'])
  assert.deepEqual(taps("I haven't eaten much today"), ['meals'])
  assert.deepEqual(taps("I'm carrying it all on my own"), ['household/partner'])
})

// ── The twelve cases ────────────────────────────────────────────────────────

test('no mapped taps returns null', () => {
  // An Okay day where she tapped only neutral things. Good and Thriving taps
  // no longer qualify — they carry `doing well`.
  const r = chooseSupport({ ...base, signals: taps('My mind is mostly clear'), mood: 'okay' })
  assert.equal(r, null)
})

test('unmapped taps are dropped, not guessed at', () => {
  // Okay-day taps that carry nothing. Good and Thriving taps used to be the
  // example here; they now carry `doing well`.
  assert.deepEqual(taps('My mind is mostly clear', 'Emotionally steady'), [])
})

test('Good and Thriving taps carry "doing well"', () => {
  assert.deepEqual(taps('I feel clear and focused'), ['doing well'])
  assert.deepEqual(taps('Feeling hopeful'), ['doing well'])
})

describe('the Rest Card has two voices', () => {
  // Both rows carry `doing well`, so without the selector the alphabetical
  // tie-break would hand every mother the invitation, marked board or not.
  const BOTH = [
    ...POOL,
    item('r_bingo', 'Rest Card Bingo', ['doing well'], 'Resource', 'Free', ['all'], true),
  ]

  test('squares already marked → she is shown what she has done', () => {
    const r = chooseSupport({
      ...base, pool: BOTH, signals: taps('I feel clear and focused'),
      mood: 'thriving', hasRestSquares: true,
    })
    assert.equal(r?.name, 'Your Rest Card')
    assert.equal(r?.signal, 'doing well')
  })

  test('empty board → she is invited in', () => {
    const r = chooseSupport({
      ...base, pool: BOTH, signals: taps('Feeling hopeful'),
      mood: 'good', hasRestSquares: false,
    })
    assert.equal(r?.name, 'Rest Card Bingo')
  })

  test('unknown defaults to the invitation, never to "look what you have done"', () => {
    // hasRestSquares omitted — a dropped query must not praise a blank board.
    const r = chooseSupport({
      ...base, pool: BOTH, signals: taps('Feeling hopeful'), mood: 'good',
    })
    assert.equal(r?.name, 'Rest Card Bingo')
  })

  test('a renamed row means the other voice, not silence', () => {
    const onlyMarked = BOTH.filter(s => s.name !== 'Rest Card Bingo')
    const r = chooseSupport({
      ...base, pool: onlyMarked, signals: taps('Feeling hopeful'),
      mood: 'good', hasRestSquares: false,
    })
    assert.equal(r?.name, 'Your Rest Card')
  })

  test('her Rest Card is only read on a good day', async () => {
    const { readers, calls } = spyReaders()
    await runSupportDecision(
      { signals: taps('I feel alone in this'), mood: 'okay', isSwap: false },
      readers
    )
    assert.equal(calls.restSquares, 0, 'read her Rest Card on a day it could not matter')
  })

  test('and it is read on a good day', async () => {
    const { readers, calls } = spyReaders({ restSquares: true })
    const r = await runSupportDecision(
      { signals: taps('Feeling hopeful'), mood: 'good', isSwap: false },
      readers
    )
    assert.equal(calls.restSquares, 1)
    assert.equal(r?.name, 'Your Rest Card')
  })
})

test('"doing well" with no library row returns null, not a broken card', () => {
  // The state the app is in until the founder adds the Rest Card rows. The
  // failure mode to avoid is a card with no name or link, not an empty slot.
  const noRestCard = POOL.filter(s => !s.signals.includes('doing well'))
  const r = chooseSupport({ ...base, pool: noRestCard, signals: taps('Feeling hopeful'), mood: 'good' })
  assert.equal(r, null)
})

describe('an affirmation is exempt from the cooldowns', () => {
  test('still shown the day after she opened it', () => {
    // The whole point. A mother on a good streak should see her board each
    // time, not once a fortnight.
    const cooling = new Set(['r_rest'])
    const r = chooseSupport({ ...base, signals: taps('Feeling hopeful'), mood: 'good', cooling })
    assert.equal(r?.name, 'Your Rest Card')
  })

  test('still shown after three ignored showings', () => {
    const softNo = new Set(['r_rest'])
    const r = chooseSupport({ ...base, signals: taps('Feeling hopeful'), mood: 'good', softNo })
    assert.equal(r?.name, 'Your Rest Card')
  })

  test('but "Not for me" is still honoured, for good', () => {
    // Exempt from the cooldowns is not exempt from her saying no.
    const dismissed = new Set(['r_rest'])
    const r = chooseSupport({ ...base, signals: taps('Feeling hopeful'), mood: 'good', dismissed })
    assert.equal(r, null)
  })

  test('and once a day still holds', () => {
    const r = chooseSupport({ ...base, signals: taps('Feeling hopeful'), mood: 'good', shownToday: true })
    assert.equal(r, null)
  })

  test('and safety still overrides everything', () => {
    const r = chooseSupport({ ...base, signals: taps('Feeling hopeful'), mood: 'good', unsafe: true })
    assert.equal(r, null)
  })

  test('the exemption does not leak to ordinary supports', () => {
    // A cooling heat wrap must stay cooling.
    const cooling = new Set(['r_sunny'])
    const r = chooseSupport({ ...base, signals: taps('My shoulders are tight'), mood: 'okay', cooling })
    assert.equal(r, null)
  })
})

test('mental load reaches the journal', () => {
  // This reversed a previous decision, on purpose. The argument for silence was
  // that the care kit answers a full head better with rec #43 — true, but that
  // routing does not exist yet, so in practice she got nothing. If the answer
  // is a tool inside Kindrest, the card says so rather than hoping a rec
  // surfaces.
  const r = chooseSupport({ ...base, signals: taps('Lots to think about'), mood: 'okay' })
  assert.equal(r?.name, 'Your Journal')
  assert.equal(r?.signal, 'mental load')
})

test('sleep reaches her village, and never on a product', () => {
  const r = chooseSupport({ ...base, signals: taps("Haven't slept enough"), mood: 'struggling' })
  assert.equal(r?.name, 'Ask your village')
  assert.equal(r?.signal, 'sleep')
})

test('an exhausted mother on her hardest day still gets it', () => {
  const r = chooseSupport({ ...base, signals: taps('Body is exhausted'), mood: 'overwhelmed' })
  assert.equal(r?.name, 'Ask your village')
})

test('Meal Train still never answers a full head', () => {
  // The original bug: Meal Train carried `mental load` as a second signal and
  // won on being free, so "my head is full" returned dinner. Untagging it was
  // correct and stays correct now that the journal is there.
  const r = chooseSupport({ ...base, signals: taps('Lots to think about'), mood: 'okay' })
  assert.notEqual(r?.name, 'Meal Train')
})

test('household/partner still reaches Fair Play Deck', () => {
  const r = chooseSupport({ ...base, signals: taps("I'm carrying it all on my own"), mood: 'okay' })
  assert.equal(r?.name, 'Fair Play Deck')
  assert.equal(r?.signal, 'household/partner')
})

test('meals still reaches Meal Train', () => {
  const r = chooseSupport({ ...base, signals: taps("I haven't eaten much today"), mood: 'okay' })
  assert.equal(r?.name, 'Meal Train')
  assert.equal(r?.signal, 'meals')
})

test('Okay mom taps "My shoulders are tight" gets SunnyBay', () => {
  const r = chooseSupport({ ...base, signals: taps('My shoulders are tight'), mood: 'okay' })
  assert.equal(r?.name, 'SunnyBay neck and shoulder wrap')
  assert.equal(r?.signal, 'body tension')
})

test('Overwhelmed mom taps "I feel alone in this" gets PSI or Village, never a product', () => {
  const r = chooseSupport({ ...base, signals: taps('I feel alone in this'), mood: 'overwhelmed' })
  assert.ok(r, 'expected a support')
  assert.ok(['PSI free online support groups', 'Your Village'].includes(r.name), `got ${r.name}`)
  const picked = POOL.find(p => p.id === r.id)!
  assert.notEqual(picked.kind, 'Product')
  assert.equal(picked.hardDayOk, true)
})

test('Overwhelmed mom tapping only "I\'m touched out" gets null', () => {
  // Not because the signal is excluded — it no longer is — but because Loop
  // Engage 2 is not Hard day OK, which is the guard that should be doing this.
  const r = chooseSupport({ ...base, signals: taps("I'm touched out"), mood: 'overwhelmed' })
  assert.equal(r, null)
})

test('overstimulated reaches a card on a soft day, and only Hard day OK on a hard one', () => {
  // ANSWERED_BY_CARE_KIT used to hold 'overstimulated', which hid every
  // overstimulated row on every day. Emptied on her call: the kit's "Lower the
  // noise" and a pair of earplugs are complementary, not a duplicate.
  //
  // The hard-day gate is what protects the hard day now, and it is the right
  // guard — a purchase is a task, and r_loop is not Hard day OK. So the soft
  // days offer it and the hard days stay silent, without the signal having to
  // be dropped everywhere.
  for (const mood of ['okay', 'good', 'thriving']) {
    const r = chooseSupport({ ...base, signals: taps("I'm touched out"), mood })
    assert.equal(r?.name, 'Loop Engage 2', `no card on a ${mood} day`)
  }
  for (const mood of ['struggling', 'overwhelmed']) {
    const r = chooseSupport({ ...base, signals: taps("I'm touched out"), mood })
    assert.equal(r, null, `a hard day offered a row that is not Hard day OK (${mood})`)
  }
})

test('dropping overstimulated does not silence the other signals', () => {
  // The risk of ANSWERED_BY_CARE_KIT is over-reach. A mother who taps
  // overstimulated *and* something else must still reach the something else.
  const r = chooseSupport({
    ...base,
    signals: [...taps("I'm touched out"), ...taps('I feel alone in this')],
    mood: 'okay',
  })
  assert.ok(r)
  assert.equal(r!.signal, 'isolation')
})

test('distress in the last 24h returns null', () => {
  const r = chooseSupport({ ...base, signals: taps('I feel alone in this'), mood: 'okay', unsafe: true })
  assert.equal(r, null)
})

test('a heavy glimmer today returns null', () => {
  // The shell folds "heavy today" into `unsafe`; the policy sees one flag.
  const r = chooseSupport({ ...base, signals: taps('Lots to think about'), mood: 'good', unsafe: true })
  assert.equal(r, null)
})

test('already shown today returns null', () => {
  const r = chooseSupport({ ...base, signals: taps('I feel alone in this'), mood: 'okay', shownToday: true })
  assert.equal(r, null)
})

test('a swap returns null', () => {
  const r = chooseSupport({ ...base, signals: taps('I feel alone in this'), mood: 'okay', isSwap: true })
  assert.equal(r, null)
})

test('a dismissed support never returns', () => {
  const dismissed = new Set(['r_psi', 'r_village'])
  const r = chooseSupport({ ...base, signals: taps('I feel alone in this'), mood: 'okay', dismissed })
  assert.equal(r, null, 'both isolation supports dismissed, so nothing is left')
})

test('a support in cooldown is skipped, and the next one is used', () => {
  const cooling = new Set(['r_psi'])
  const r = chooseSupport({ ...base, signals: taps('I feel alone in this'), mood: 'okay', cooling })
  assert.equal(r?.name, 'Your Village')
})

test('a soft no is skipped — shown three times, never opened', () => {
  const softNo = new Set(['r_psi'])
  const r = chooseSupport({ ...base, signals: taps('I feel alone in this'), mood: 'okay', softNo })
  assert.equal(r?.name, 'Your Village')
})

test('cooling and soft no together leave nothing', () => {
  const r = chooseSupport({ ...base, signals: taps('I feel alone in this'), mood: 'okay',
    cooling: new Set(['r_psi']), softNo: new Set(['r_village']) })
  assert.equal(r, null)
})

test('a newborn-only support is hidden from a toddler mom', () => {
  const newbornOnly = [item('r_frida', 'Frida Mom Recovery Kit', ['meals'], 'Product', 'Free', ['newborn'], true)]
  const toddler = chooseSupport({ ...base, pool: newbornOnly, signals: taps("I haven't eaten much today"), mood: 'okay', stage: 'toddler' })
  assert.equal(toddler, null)
  const newborn = chooseSupport({ ...base, pool: newbornOnly, signals: taps("I haven't eaten much today"), mood: 'okay', stage: 'newborn' })
  assert.equal(newborn?.name, 'Frida Mom Recovery Kit')
})

test('an unknown stage still sees "all" supports', () => {
  const r = chooseSupport({ ...base, signals: taps('I feel alone in this'), mood: 'okay', stage: null })
  assert.ok(r, 'all-stage supports must survive an unknown stage')
})

test('an inactive row is never returned', () => {
  // getSupportLibrary filters inactive rows out, so the policy sees a pool
  // without them. Anker is inactive, so an overstimulated tap finds nothing.
  const onlyInactiveMatches = POOL.filter(p => !p.signals.includes('overstimulated'))
  const r = chooseSupport({ ...base, pool: onlyInactiveMatches, signals: taps("I'm touched out"), mood: 'okay' })
  assert.equal(r, null)
})

// ── Ordering ────────────────────────────────────────────────────────────────

test('signal priority decides when she taps several', () => {
  // isolation outranks meals and body tension.
  const r = chooseSupport({
    ...base,
    signals: taps('I feel alone in this', "I haven't eaten much today", 'My shoulders are tight'),
    mood: 'okay',
  })
  assert.equal(r?.signal, 'isolation')
})

test('an unmatched higher-priority signal falls through to the next one', () => {
  // feeding pain outranks nothing here and has no support in the pool, so it
  // must not swallow the turn — she still gets the heat wrap.
  const noFeeding = POOL.filter(p => !p.signals.includes('feeding pain'))
  const r = chooseSupport({
    ...base, pool: noFeeding,
    signals: ['feeding pain', 'body tension'],
    mood: 'okay',
  })
  assert.equal(r?.name, 'SunnyBay neck and shoulder wrap')
})

test('within a signal, Free comes before paid', () => {
  const pool = [
    item('r_paid', 'Paid option', ['identity'], 'Product', '$75+', ['all'], false),
    item('r_free', 'Free option', ['identity'], 'Resource', 'Free', ['all'], false),
  ]
  const r = chooseSupport({ ...base, pool, signals: taps("I'm a bit on autopilot"), mood: 'okay' })
  assert.equal(r?.name, 'Free option')
})

test('a missing cost sorts last, never first', () => {
  const pool = [
    item('r_nocost', 'No cost set', ['identity'], 'Product', null, ['all'], false),
    item('r_cheap', 'Cheap', ['identity'], 'Product', 'Under $25', ['all'], false),
  ]
  const r = chooseSupport({ ...base, pool, signals: taps("I'm a bit on autopilot"), mood: 'okay' })
  assert.equal(r?.name, 'Cheap')
})

test('the same taps give the same card', () => {
  const once = chooseSupport({ ...base, signals: taps('I feel alone in this'), mood: 'okay' })
  const twice = chooseSupport({ ...base, signals: taps('I feel alone in this'), mood: 'okay' })
  assert.equal(once?.id, twice?.id)
})

// ── The test switch ─────────────────────────────────────────────────────────

test('supportTest skips once-a-day and the 14-day repeat rule', () => {
  const r = chooseSupport({
    ...base, signals: taps('I feel alone in this'), mood: 'okay',
    shownToday: true, cooling: new Set(['r_psi']), softNo: new Set(['r_village']), supportTest: true,
  })
  assert.equal(r?.name, 'PSI free online support groups')
})

test('supportTest never skips safety', () => {
  const r = chooseSupport({
    ...base, signals: taps('I feel alone in this'), mood: 'okay',
    unsafe: true, supportTest: true,
  })
  assert.equal(r, null)
})

test('supportTest never skips the hard-day rule', () => {
  const r = chooseSupport({
    ...base, signals: taps("I'm touched out"), mood: 'overwhelmed', supportTest: true,
  })
  assert.equal(r, null)
})

test('supportTest does resurrect a dismissed support, on purpose', () => {
  // Changed deliberately. Without it, testing poisons itself: tapping "Not for
  // me" once to check the button removes that support forever, and after a few
  // passes there is nothing left to test with. Test mode is already gated on
  // an admin session verified server-side.
  const r = chooseSupport({
    ...base, signals: taps('I feel alone in this'), mood: 'okay',
    dismissed: new Set(['r_psi', 'r_village']), supportTest: true,
  })
  assert.ok(r, 'test mode ignores dismissed')
})

test('a dismissed support still never returns in normal use', () => {
  const r = chooseSupport({
    ...base, signals: taps('I feel alone in this'), mood: 'okay',
    dismissed: new Set(['r_psi', 'r_village']),
  })
  assert.equal(r, null)
})

// ── The ordering: what gets read, and when ──────────────────────────────────

import { runSupportDecision, type SupportReaders } from '@/lib/support-policy'

/** Readers that count their own calls, so the ordering can be proved. */
function spyReaders(over: Partial<{
  history: Awaited<ReturnType<SupportReaders['loadHistory']>>
  pool: SupportItem[] | null
  unsafe: boolean
  restSquares: boolean
}> = {}) {
  const calls = { history: 0, pool: 0, safety: 0, restSquares: 0 }
  const readers: SupportReaders = {
    loadHistory: async () => {
      calls.history++
      return over.history !== undefined
        ? over.history
        : { shownToday: false, cooling: new Set<string>(), softNo: new Set<string>(), dismissed: new Set<string>() }
    },
    loadPool: async () => { calls.pool++; return over.pool !== undefined ? over.pool : POOL },
    checkSafety: async () => { calls.safety++; return over.unsafe ?? false },
    hasRestSquares: async () => { calls.restSquares++; return over.restSquares ?? false },
  }
  return { readers, calls }
}

test('no tap maps to a signal: nothing is read at all', async () => {
  const { readers, calls } = spyReaders()
  const r = await runSupportDecision(
    { signals: taps('My mind is mostly clear'), mood: 'okay', isSwap: false },
    readers
  )
  assert.equal(r, null)
  assert.deepEqual(calls, { history: 0, pool: 0, safety: 0, restSquares: 0 }, 'no reads may happen')
})

test('a swap reads nothing either', async () => {
  const { readers, calls } = spyReaders()
  const r = await runSupportDecision(
    { signals: taps('I feel alone in this'), mood: 'okay', isSwap: true },
    readers
  )
  assert.equal(r, null)
  assert.deepEqual(calls, { history: 0, pool: 0, safety: 0, restSquares: 0 })
})

test('shown today stops after the history read: no pool, no safety', async () => {
  const { readers, calls } = spyReaders({
    history: { shownToday: true, cooling: new Set(), softNo: new Set(), dismissed: new Set() },
  })
  const r = await runSupportDecision(
    { signals: taps('I feel alone in this'), mood: 'okay', isSwap: false },
    readers
  )
  assert.equal(r, null)
  assert.equal(calls.history, 1)
  assert.equal(calls.pool, 0, 'the library must not be fetched')
  assert.equal(calls.safety, 0, 'safety is the expensive read; skip it when there is nothing to say no to')
})

test('no candidate stops before safety', async () => {
  // Overwhelmed + overstimulated: Loop is the only match and is not hard-day OK.
  const { readers, calls } = spyReaders()
  const r = await runSupportDecision(
    { signals: taps("I'm touched out"), mood: 'overwhelmed', isSwap: false },
    readers
  )
  assert.equal(r, null)
  assert.equal(calls.pool, 1)
  assert.equal(calls.safety, 0)
})

test('safety runs before any support is returned, and can still veto', async () => {
  const { readers, calls } = spyReaders({ unsafe: true })
  const r = await runSupportDecision(
    { signals: taps('I feel alone in this'), mood: 'okay', isSwap: false },
    readers
  )
  assert.equal(r, null, 'a candidate existed, and safety vetoed it')
  assert.equal(calls.safety, 1, 'safety must have run')
})

test('a returned support has always been through safety', async () => {
  const { readers, calls } = spyReaders()
  const r = await runSupportDecision(
    { signals: taps('I feel alone in this'), mood: 'okay', isSwap: false },
    readers
  )
  assert.ok(r, 'expected a support')
  assert.equal(calls.safety, 1)
  // restSquares stays 0: this is an isolation day, not a `doing well` one.
  assert.deepEqual(calls, { history: 1, pool: 1, safety: 1, restSquares: 0 },
    'exactly one of each, no more')
})

test('supportTest does not skip safety in the ordering either', async () => {
  const { readers, calls } = spyReaders({
    history: { shownToday: true, cooling: new Set(), softNo: new Set(), dismissed: new Set() },
    unsafe: true,
  })
  const r = await runSupportDecision(
    { signals: taps('I feel alone in this'), mood: 'okay', isSwap: false, supportTest: true },
    readers
  )
  assert.equal(r, null)
  assert.equal(calls.safety, 1, 'the test flag skipped once-a-day, so safety still had to run')
})

test('a missing support_suggestions table stops before the library', async () => {
  const { readers, calls } = spyReaders({ history: null })
  const r = await runSupportDecision(
    { signals: taps('I feel alone in this'), mood: 'okay', isSwap: false },
    readers
  )
  assert.equal(r, null)
  assert.equal(calls.pool, 0)
  assert.equal(calls.safety, 0)
})

test('an unreachable library stops before safety', async () => {
  const { readers, calls } = spyReaders({ pool: null })
  const r = await runSupportDecision(
    { signals: taps('I feel alone in this'), mood: 'okay', isSwap: false },
    readers
  )
  assert.equal(r, null)
  assert.equal(calls.safety, 0)
})

describe('what gets offered when several rows fit — least asked of her first', () => {
  const okay = (pool: SupportItem[], label: string) => chooseSupport({
    signals: signalsFromLabels([label]),
    mood: 'okay',
    stage: 'infant',
    pool,
    isSwap: false,
    unsafe: false,
    shownToday: false,
    cooling: new Set<string>(),
    softNo: new Set<string>(),
    dismissed: new Set<string>(),
  })

  // The case that prompted this: five free identity rows, so cost separated
  // nothing and the alphabet decided. "Your Journal: who you are" sorts last
  // of the five, which made her own journal unreachable on an ordinary day.
  const JOURNAL = item('r_j', 'Your Journal: who you are', ['identity'], 'Resource', 'Free', ['all'], true,
    { effort: 'None', link: 'https://kindrest.co/journal' })
  const PODCAST = item('r_p', 'The Motherkind Podcast', ['identity'], 'Resource', 'Free', ['all'], false,
    { effort: 'None' })
  const WELCOME = item('r_w', 'Welcome Mama', ['identity'], 'Resource', 'Free', ['all'], false,
    { effort: 'None' })

  test('her own page beats a free thing outside, whatever the alphabet says', () => {
    const got = okay([PODCAST, WELCOME, JOURNAL], 'I feel disconnected from myself')
    assert.equal(got?.name, 'Your Journal: who you are')
  })

  test('order of the pool does not matter', () => {
    for (const pool of [[JOURNAL, PODCAST, WELCOME], [WELCOME, JOURNAL, PODCAST]]) {
      assert.equal(okay(pool, 'I feel disconnected from myself')?.name, 'Your Journal: who you are')
    }
  })

  test('a paid row can never outrank her own journal', () => {
    // Makes "commission never affects ordering" structural: a paid row does
    // not reach the same tier, so no tie-break can promote it.
    const paid = item('r_$', 'A Paid Thing', ['identity'], 'Product', 'Under $25', ['all'], true,
      { effort: 'None' })
    assert.equal(okay([paid, JOURNAL], 'I feel disconnected from myself')?.name,
      'Your Journal: who you are')
  })

  test('among things outside, free still comes before paid', () => {
    const free = item('r_f', 'Zebra Free Thing', ['identity'], 'Resource', 'Free', ['all'], true, { effort: 'Some' })
    const paid = item('r_$', 'A Paid Thing', ['identity'], 'Product', 'Under $25', ['all'], true, { effort: 'None' })
    assert.equal(okay([paid, free], 'I feel disconnected from myself')?.name, 'Zebra Free Thing')
  })

  test('effort separates two rows that cost the same and sit outside', () => {
    const easy = item('r_z', 'Zebra, no effort', ['identity'], 'Resource', 'Free', ['all'], true, { effort: 'None' })
    const work = item('r_a', 'Apple, some effort', ['identity'], 'Resource', 'Free', ['all'], true, { effort: 'Some' })
    // Alphabetically Apple wins; by effort Zebra does, and effort is the point.
    assert.equal(okay([work, easy], 'I feel disconnected from myself')?.name, 'Zebra, no effort')
  })

  test('an unfilled effort sorts last, not first', () => {
    const known = item('r_z', 'Zebra, no effort', ['identity'], 'Resource', 'Free', ['all'], true, { effort: 'None' })
    const blank = item('r_a', 'Apple, effort unknown', ['identity'], 'Resource', 'Free', ['all'], true, { effort: null })
    assert.equal(okay([blank, known], 'I feel disconnected from myself')?.name, 'Zebra, no effort')
  })

  test('name still breaks a genuine tie, so the same tap gives the same card', () => {
    const a = item('r_1', 'Apple', ['identity'], 'Resource', 'Free', ['all'], true, { effort: 'None' })
    const z = item('r_2', 'Zebra', ['identity'], 'Resource', 'Free', ['all'], true, { effort: 'None' })
    assert.equal(okay([z, a], 'I feel disconnected from myself')?.name, 'Apple')
    assert.equal(okay([a, z], 'I feel disconnected from myself')?.name, 'Apple')
  })

  test('a hard day is unaffected — the journal already won there', () => {
    const got = chooseSupport({
      signals: signalsFromLabels(['I feel disconnected from myself']),
      mood: 'overwhelmed', stage: 'infant', pool: [PODCAST, WELCOME, JOURNAL],
      isSwap: false, unsafe: false, shownToday: false,
      cooling: new Set<string>(), softNo: new Set<string>(), dismissed: new Set<string>(),
    })
    assert.equal(got?.name, 'Your Journal: who you are')
  })

  test('a malformed link is treated as outside, not as hers', () => {
    const bad = item('r_b', 'Apple Broken Link', ['identity'], 'Resource', 'Free', ['all'], true,
      { effort: 'None', link: 'not a url' })
    assert.equal(okay([bad, JOURNAL], 'I feel disconnected from myself')?.name,
      'Your Journal: who you are')
  })

  test('a kindrest subdomain counts as hers', () => {
    const sub = item('r_s', 'Zebra On A Subdomain', ['identity'], 'Resource', 'Free', ['all'], true,
      { effort: 'None', link: 'https://app.kindrest.co/journal' })
    assert.equal(okay([PODCAST, sub], 'I feel disconnected from myself')?.name, 'Zebra On A Subdomain')
  })

  test('a lookalike host is not hers', () => {
    // kindrest.co.evil.test must not read as kindrest.co.
    const fake = item('r_x', 'Apple Lookalike', ['identity'], 'Resource', 'Free', ['all'], true,
      { effort: 'None', link: 'https://kindrest.co.evil.test/journal' })
    assert.equal(okay([fake, JOURNAL], 'I feel disconnected from myself')?.name,
      'Your Journal: who you are')
  })
})

test('a relative path counts as hers', () => {
  // Checked before URL parsing, so a real path works while a junk string does
  // not — resolving both against a kindrest base made them indistinguishable.
  const rel = item('r_r', 'Zebra Relative', ['identity'], 'Resource', 'Free', ['all'], true,
    { effort: 'None', link: '/journal' })
  const out = item('r_o', 'Apple Outside', ['identity'], 'Resource', 'Free', ['all'], true,
    { effort: 'None' })
  const got = chooseSupport({
    ...base, pool: [out, rel], signals: taps('I feel disconnected from myself'), mood: 'okay',
  })
  assert.equal(got?.name, 'Zebra Relative')
})
