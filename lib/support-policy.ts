/**
 * The support-card policy. No IO, nothing imported that touches a network or a
 * database — which is what makes it testable exactly, including the cases that
 * matter most and are hardest to reproduce live.
 *
 * `lib/support-decision.ts` is the shell that fetches what this needs.
 */

import type { SupportItem } from '@/lib/airtable'
import type { Indicator } from '@/lib/types'

type Signal = NonNullable<Indicator['signal']>

/**
 * Which need gets answered when she taps several.
 *
 * Connection first, then the things that keep a body going, then the things
 * she carries, then the slower work of identity. Sleep and body recovery sit
 * last because almost nothing bought can fix either, so offering something for
 * them reads as a product pitch rather than help.
 */
const SIGNAL_PRIORITY: Signal[] = [
  'isolation',
  'meals',
  'mental load',
  'overstimulated',
  'body tension',
  'household/partner',
  'identity',
  'sleep',
  'body recovery',
  'feeding pain',
]

/** Cheapest first within a signal. Free genuinely first, then ascending. */
const COST_ORDER: Record<string, number> = {
  'Free': 0,
  'Under $25': 1,
  '$25 - $75': 2,
  '$75+': 3,
}
const UNKNOWN_COST = 4

/** The stored check-in vocabulary, not Airtable's mood_label. */
const HARD_DAY_MOODS = new Set(['overwhelmed', 'struggling'])

export interface SupportSuggestion {
  id: string
  name: string
  whyItHelps: string | null
  link: string | null
  signal: Signal
}


/**
 * The policy, with no IO.
 *
 * Every rule lives here and nothing here reaches a network or a database, so
 * the behaviour can be tested exactly — including the cases that matter most
 * and are hardest to reproduce live, like distress in the last 24 hours.
 * `decideSupport` below is the thin shell that fetches what this needs.
 */
export function chooseSupport(input: {
  signals: Signal[]
  mood: string
  stage?: string | null
  pool: SupportItem[]
  isSwap: boolean
  unsafe: boolean
  shownToday: boolean
  recent: Set<string>
  dismissed: Set<string>
  supportTest?: boolean
}): SupportSuggestion | null {
  const { signals, mood, stage, pool, isSwap, unsafe, shownToday, recent, dismissed, supportTest } = input

  // A swap changes the recommendations, not the support. She keeps the card she
  // already has — re-deciding would make it flicker while she is choosing.
  if (isSwap) return null

  // Never skipped, not even for the test flag. A mother in distress is not
  // someone to hand a shopping link to.
  if (unsafe) return null

  if (signals.length === 0) return null
  if (!supportTest && shownToday) return null

  const hardDay = HARD_DAY_MOODS.has((mood ?? '').toLowerCase())

  const eligible = pool.filter(s => {
    if (hardDay && !s.hardDayOk) return false
    if (!stageMatches(s, stage)) return false
    if (dismissed.has(s.id)) return false
    if (!supportTest && recent.has(s.id)) return false
    return s.signals.some(sig => signals.includes(sig as Signal))
  })
  if (eligible.length === 0) return null

  // Highest-priority signal she actually tapped, then cheapest within it.
  for (const signal of SIGNAL_PRIORITY) {
    if (!signals.includes(signal)) continue
    const forSignal = eligible.filter(s => s.signals.includes(signal))
    if (forSignal.length === 0) continue

    forSignal.sort((a, b) =>
      (COST_ORDER[a.cost ?? ''] ?? UNKNOWN_COST) - (COST_ORDER[b.cost ?? ''] ?? UNKNOWN_COST) ||
      a.name.localeCompare(b.name)     // stable, so the same tap gives the same card
    )

    const pick = forSignal[0]
    return { id: pick.id, name: pick.name, whyItHelps: pick.whyItHelps, link: pick.link, signal }
  }

  return null
}


/** `all`, or her stage explicitly. Unknown stage sees only `all`. */
function stageMatches(s: SupportItem, stage: string | null | undefined): boolean {
  if (s.stages.includes('all')) return true
  if (!stage) return false
  return s.stages.includes(stage)
}

/** Exported for tests only. */
export const __test = { SIGNAL_PRIORITY, COST_ORDER, stageMatches }
