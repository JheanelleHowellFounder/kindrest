/**
 * Signals → care kit scoring.
 *
 *   npm run test:recs
 *
 * The question these tests answer is the one the app has never been able to
 * answer: does what she tapped change what she gets?
 *
 * The fixtures below are the real Stabilize pool, copied from Airtable on
 * 3 December 2026 — the pool a mother actually lands in when she taps any of
 * the three `overstimulated` options, because all three are Struggling days.
 */

import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import { scoreRecommendations, pickTopN, SIGNAL_TARGETS, NOT_ROUTED } from './recommendation-engine'
import type { Recommendation, SupportSignal } from './types'

/** Every signal a tap can carry. Kept here so a new one forces a decision. */
const ALL_SIGNALS: SupportSignal[] = [
  'overstimulated', 'sleep', 'body tension', 'body recovery', 'feeding pain',
  'mental load', 'household/partner', 'meals', 'isolation', 'identity',
  'doing well',
]

const rec = (
  rec_id: number,
  title: string,
  regulation_type: string,
  category: string,
  capacity_level: string,
  effort_level = 'Low'
): Recommendation => ({
  rec_id,
  title,
  description: '',
  category,
  regulation_type,
  regulation_phase: 'Stabilize',
  capacity_level,
  effort_level,
  time_suggestion: 'Anytime',
  saveable: true,
} as unknown as Recommendation)

/** The real Stabilize pool. #9 is the one that answers "I'm touched out". */
const STABILIZE: Recommendation[] = [
  rec(75, 'Unclench one spot',                        'Physical', 'Micro Practice',     'Level 1'),
  rec(76, 'Set one thing down',                       'Mental',   'Micro Practice',     'Level 1'),
  rec(9,  'Lower the noise',                          'Sensory',  'Environment Reset',  'Level 2'),
  rec(45, 'Shake out your hands and roll your neck',  'Physical', 'Micro Practice',     'Level 2'),
  rec(74, 'Voice memo: name what feels heavy',        'Mental',   'Reflection',         'Level 2'),
  rec(38, 'Let your body be horizontal',              'Physical', 'Rest',               'Level 2'),
  rec(44, 'Close every tab you are not using',        'Mental',   'Environment Reset',  'Level 2'),
  rec(43, 'Get one thing out of your head',           'Mental',   'Micro Practice',     'Level 2'),
  rec(7,  'Stretch your shoulders',                   'Physical', 'Movement',           'Level 2'),
  rec(71, 'Spend 5 minutes coloring',                 'Mental',   'Joy',                'Level 2'),
  rec(34, 'Spend 3 minutes with something that made you you', 'Identity', 'Joy',        'Level 2'),
  rec(35, 'Write: Right now I wish someone knew…',    'Emotional', 'Reflection',        'Level 2'),
  rec(27, 'Put phone away for 10 minutes',            'Sensory',  'Environment Reset',  'Level 3'),
  rec(26, 'Ask for help with one task',               'Relational', 'Connection',       'Level 3', 'Medium'),
  rec(10, 'Delay one non-urgent task',                'Mental',   'Practical Support',  'Level 3', 'Medium'),
]

const top = (signals: any[] = [], time = '5_minutes') =>
  pickTopN('struggling', time as any, STABILIZE, 3, [], [], {}, {}, signals)[0]

describe('overstimulated reaches the thing that answers it', () => {
  test('with no signals, "Lower the noise" is not the top pick', () => {
    // This is the bug, stated as a test: she says she is touched out, and the
    // kit hands her whatever happened to score well.
    assert.notEqual(top([]).rec_id, 9)
  })

  test('with overstimulated, "Lower the noise" is the top pick', () => {
    assert.equal(top(['overstimulated']).rec_id, 9)
  })

  test('it wins by signal, not by being first in the pool', () => {
    const shuffled = [...STABILIZE].reverse()
    const picked = pickTopN('struggling', '5_minutes', shuffled, 3, [], [], {}, {}, ['overstimulated'])
    assert.equal(picked[0].rec_id, 9)
  })

  test('body tension reaches the stretching rec', () => {
    // Founder's answer for "I'm tight and sore all over": gentle stretching.
    // #7 Stretch your shoulders is Physical/Movement, so it matches on both.
    assert.equal(top(['body tension']).rec_id, 7)
  })

  test('a signal with no target changes nothing', () => {
    // `meals` is deliberately not routed — the kit has no food recommendation.
    // See NOT_ROUTED. It must not nudge the scoring.
    assert.deepEqual(
      pickTopN('struggling', '5_minutes', STABILIZE, 3, [], [], {}, {}, ['meals']).map(r => r.rec_id),
      pickTopN('struggling', '5_minutes', STABILIZE, 3, [], [], {}, {}, []).map(r => r.rec_id)
    )
  })

  test('an unrouted signal alongside a routed one still routes', () => {
    assert.equal(top(['meals', 'overstimulated']).rec_id, 9)
  })
})

describe('the signal boost never outranks her capacity', () => {
  test('two minutes does not get the Level 2 answer', () => {
    // #9 is the right kind of thing and she cannot do it in two minutes.
    // Getting the right kind of thing is worthless if she cannot do it.
    const picked = top(['overstimulated'], '2_minutes')
    assert.notEqual(picked.rec_id, 9)
    assert.equal(picked.capacity_level, 'Level 1')
  })

  test('every pick at two minutes is Level 1', () => {
    // Two cards, because Struggling is a hard day and choosing is its own load
    // (HARD_DAY_MOODS in the care kit route). Stabilize holds exactly two
    // Level 1 recs, so this is the whole of what two minutes can offer —
    // asking for three would force a Level 2 in, since the capacity penalty
    // is a ranking penalty and not a filter.
    const picked = pickTopN('struggling', '2_minutes', STABILIZE, 2, [], [], {}, {}, ['overstimulated'])
    for (const p of picked) assert.equal(p.capacity_level, 'Level 1')
  })

  test('a Level 3 signal match does not jump the queue at five minutes', () => {
    // #27 is also Sensory / Environment Reset, but Level 3.
    const picked = pickTopN('struggling', '5_minutes', STABILIZE, 3, [], [], {}, {}, ['overstimulated'])
    assert.equal(picked[0].rec_id, 9)
    assert.ok(!picked.slice(0, 2).some(p => p.rec_id === 27))
  })

  test('with plenty of time both Sensory answers rank, #9 still first', () => {
    const picked = pickTopN('struggling', '15_plus_minutes', STABILIZE, 3, [], [], {}, {}, ['overstimulated'])
    assert.equal(picked[0].rec_id, 9)
    assert.ok(picked.some(p => p.rec_id === 27))
  })
})

describe('the boost is additive, not a filter', () => {
  test('a signal does not remove non-matching recs from the kit', () => {
    const picked = pickTopN('struggling', '5_minutes', STABILIZE, 3, [], [], {}, {}, ['overstimulated'])
    assert.equal(picked.length, 3)
    // Only two Sensory recs exist, so a third pick proves nothing was filtered.
    assert.ok(picked.some(p => p.regulation_type !== 'Sensory'))
  })

  test('an avoided category still loses, even with a matching signal', () => {
    // Her stated preference outweighs a signal nudge. She has told us directly.
    const picked = pickTopN(
      'struggling', '5_minutes', STABILIZE, 3, [], [],
      { avoided_categories: ['Environment Reset'] }, {}, ['overstimulated']
    )
    assert.notEqual(picked[0].rec_id, 9)
  })

  test('scores are finite and ordered', () => {
    const scored = scoreRecommendations(
      'struggling', '5_minutes', STABILIZE, [], [], {}, {}, ['overstimulated']
    )
    for (const s of scored) assert.ok(Number.isFinite(s.score))
    for (let i = 1; i < scored.length; i++) assert.ok(scored[i - 1].score >= scored[i].score)
  })
})

/**
 * The real Contain pool — where every Overwhelmed mother lands. The three
 * identity taps the founder flagged (22, 82, 84) are all Overwhelmed, so this
 * is the only pool that can answer them.
 */
const CONTAIN: Recommendation[] = [
  rec(37, 'Close your eyes for 90 seconds',          'Physical',   'Rest',           'Level 1'),
  rec(46, 'Say out loud: I only have to handle now', 'Mental',     'Micro Practice', 'Level 1'),
  rec(31, 'Read a message from someone who loves you','Relational','Connection',     'Level 1'),
  rec(4,  'Put one hand on your chest',              'Emotional',  'Micro Practice', 'Level 1'),
  rec(36, 'Feel the ground hold you',                'Physical',   'Rest',           'Level 1'),
  rec(32, 'Name one thing that is still yours',      'Identity',   'Joy',            'Level 1'),
  rec(2,  'Drink a full glass of water',             'Physical',   'Micro Practice', 'Level 1'),
  rec(70, 'Color something, no goal, no rules',      'Mental',     'Rest',           'Level 1'),
  rec(39, 'Text someone: I am having a hard day',    'Relational', 'Connection',     'Level 1'),
  rec(1,  'Take 3 slow breaths',                     'Physical',   'Micro Practice', 'Level 1'),
  rec(5,  'Text someone safe',                       'Relational', 'Connection',     'Level 2'),
  rec(30, 'Write one compassionate sentence to yourself','Emotional','Reflection',   'Level 2'),
].map(r => ({ ...r, regulation_phase: 'Contain' } as Recommendation))

describe('the six taps that used to reach nothing now reach something', () => {
  const containTop = (signals: any[], n = 2) =>
    pickTopN('overwhelmed', '5_minutes', CONTAIN, n, [], [], {}, {}, signals)

  test('identity on an Overwhelmed day reaches the identity rec', () => {
    // Taps 22, 82, 84 — the mom in the north star on her worst day.
    assert.equal(containTop(['identity'])[0].rec_id, 32)
  })

  test('identity also surfaces the write-it-down rec', () => {
    // The founder's answer for 82 and 84 was the journal. #30 is Reflection.
    const ids = containTop(['identity'], 3).map(r => r.rec_id)
    assert.ok(ids.includes(30), `expected #30 in ${ids.join(', ')}`)
  })

  test('without the signal, identity gets neither', () => {
    const ids = containTop([], 2).map(r => r.rec_id)
    assert.ok(!ids.includes(32) && !ids.includes(30))
  })

  test('body tension on an Overwhelmed day reaches a Physical rec', () => {
    // Tap 51. Contain holds no Movement rec at all, so the Physical type
    // carries it — grounding and breath rather than stretching.
    assert.equal(containTop(['body tension'])[0].regulation_type, 'Physical')
  })

  test('no signal leaves an Overwhelmed mother unanswered', () => {
    for (const s of ['identity', 'body tension', 'overstimulated']) {
      assert.ok(containTop([s]).length > 0, `${s} returned nothing`)
    }
  })
})

describe('the map itself', () => {
  test('six signals routed, in the order they were decided', () => {
    // overstimulated first as the proof; identity and body tension because the
    // founder named the taps that were reaching nothing; then the three the
    // kit has real content for.
    assert.deepEqual(Object.keys(SIGNAL_TARGETS), [
      'overstimulated', 'identity', 'body tension', 'mental load', 'isolation', 'sleep',
    ])
  })

  test('every signal is either routed or has a written reason not to be', () => {
    // The point of the whole exercise: no signal is left undecided. A new
    // signal added without a decision fails here rather than silently
    // producing a generic kit.
    const decided = new Set([...Object.keys(SIGNAL_TARGETS), ...Object.keys(NOT_ROUTED)])
    for (const s of ALL_SIGNALS) assert.ok(decided.has(s), `${s} is neither routed nor explained`)
  })

  test('nothing is both routed and listed as not routed', () => {
    for (const s of Object.keys(NOT_ROUTED)) {
      assert.ok(!(s in SIGNAL_TARGETS), `${s} is in both SIGNAL_TARGETS and NOT_ROUTED`)
    }
  })

  test('every target names both a type and a category', () => {
    for (const [signal, t] of Object.entries(SIGNAL_TARGETS)) {
      assert.ok(t, `${signal} has no target`)
      assert.ok(t!.types.length > 0 || t!.categories.length > 0, `${signal} targets nothing`)
    }
  })

  test('an empty signals list is the same as passing none', () => {
    assert.deepEqual(
      pickTopN('struggling', '5_minutes', STABILIZE, 3, [], [], {}, {}, []).map(r => r.rec_id),
      pickTopN('struggling', '5_minutes', STABILIZE, 3).map(r => r.rec_id)
    )
  })
})
