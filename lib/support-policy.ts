/**
 * The support-card policy. No IO, nothing imported that touches a network or a
 * database — which is what makes it testable exactly, including the cases that
 * matter most and are hardest to reproduce live.
 *
 * `lib/support-decision.ts` is the shell that fetches what this needs.
 */

import type { SupportItem } from '@/lib/airtable'
import { isInAppLink } from '@/lib/links'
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
  // Last, and it never competes: a mother is either having a good day or she is
  // not, and no Good or Thriving tap carries any other signal.
  'doing well',
]

/**
 * Signals the care kit answers, so the support card does not.
 *
 * `overstimulated` is not here because nothing could be offered — it is here
 * because all three of its taps are Struggling days, and on a hard day a
 * purchase is a task, not relief. The honest answer is something free she can
 * do in ninety seconds with what is already in the house, and the care kit
 * already holds it: #9 "Lower the noise". SIGNAL_TARGETS in
 * lib/recommendation-engine.ts routes her there.
 *
 * A signal listed here must be answered by the kit, not merely dropped.
 * Removing the card without routing the kit is how a mother says something and
 * gets nothing.
 */
const ANSWERED_BY_CARE_KIT = new Set<Signal>([
  // Was ['overstimulated']. Emptied on her call: the kit's "Lower the noise"
  // and a pair of earplugs are complementary, not a duplicate, so excluding
  // the signal outright hid two rows she had reviewed and ticked active.
  //
  // Note that emptying this changes nothing on its own. All three
  // overstimulated taps are Overwhelmed-day taps, and a hard day offers only
  // `Hard day OK` rows — so whether she ever sees one is her tick in Airtable,
  // not this line.
])

/**
 * The two Rest Card rows, by the name they carry in Airtable.
 *
 * Matching on a name is not something to do twice. It is here because these
 * two rows are one support with two voices, and nothing in the table says
 * which is which — there is no variant column, and adding one for a single
 * case would be worse. If either is renamed the policy falls through to the
 * other rather than going silent, which is the safe direction.
 */
const REST_CARD_MARKED = 'Your Rest Card'
const REST_CARD_EMPTY = 'Rest Card Bingo'

/** Cheapest first within a signal. Free genuinely first, then ascending. */
const COST_ORDER: Record<string, number> = {
  'Free': 0,
  'Under $25': 1,
  '$25 - $75': 2,
  '$75+': 3,
}
const UNKNOWN_COST = 4

/** Least of her first, within a tier. Unfilled sorts last, not first. */
/**
 * Bumped by hand whenever the ordering changes.
 *
 * It exists because a test run was spent on a question no one could answer
 * from the screen: is this the build with the change in it? The flag strip
 * shows this string, so the answer is always visible.
 */
export const POLICY_VERSION = 'order-2: in-app, cost, effort, name'

const EFFORT_ORDER: Record<string, number> = {
  'None': 0,
  'Low': 1,
  'Some': 2,
}
const UNKNOWN_EFFORT = 3

/**
 * How much does this ask of her? Lower asks less.
 *
 *   0  already hers — a page inside Kindrest. No new tab, no account, no
 *      stranger, nothing to buy, and a thing she already owns.
 *   1  everything else, ordered by cost below.
 *
 * This replaced an ordering of cost-then-alphabet, under which every row for a
 * signal was Free and so the alphabet decided. "Your Journal: who you are"
 * sorts last of five free identity rows, which meant a mother on an ordinary
 * day who said she felt disconnected from herself was handed a podcast, and
 * her own journal was structurally unreachable unless the day was hard enough
 * to filter the others out. Nobody chose that; the letter Y did.
 *
 * Derived from the link rather than stored, so there is no field to keep in
 * step and no way for the two to disagree.
 *
 * It also makes "commission never affects ordering" structurally true rather
 * than a policy we maintain: a paid row cannot outrank her own journal under
 * any tie-break, because it never reaches the same tier.
 */
function askLevel(link: string | null | undefined): number {
  return isInAppLink(link) ? 0 : 1
}

/** The stored check-in vocabulary, not Airtable's mood_label. */
/** The moods that show two cards instead of three, and only `Hard day OK`
 *  rows. Exported because the care-kit route needs the same answer, and two
 *  copies of it drifting apart is a silent way to get the hard day wrong. */
export const HARD_DAY_MOODS = new Set(['overwhelmed', 'struggling'])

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
  cooling: Set<string>
  softNo: Set<string>
  dismissed: Set<string>
  supportTest?: boolean
  /** Has she marked anything on her current Rest Card? Decides which voice. */
  hasRestSquares?: boolean
}): SupportSuggestion | null {
  const { signals, mood, stage, pool, isSwap, unsafe, shownToday, cooling, softNo, dismissed, supportTest,
    hasRestSquares = false } = input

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

    // The cooldowns exist for offers she might not want: do not nag a mother
    // about a heat wrap. An affirmation is the opposite kind of thing. Without
    // this exemption, a mother who tapped her Rest Card once would not be shown
    // it again for fourteen days, however many good days she had in between.
    //
    // She can still turn it off for good — a dismissal is honoured, and the
    // once-a-day cap and the safety override above both still apply.
    const affirmation = s.signals.includes('doing well')

    // Test mode ignores all three. Without that, testing poisons itself:
    // tapping "Not for me" to check the button removes that support forever,
    // and after a handful of passes there is nothing left to test with.
    if (!supportTest && dismissed.has(s.id)) return false
    if (!supportTest && !affirmation && cooling.has(s.id)) return false
    if (!supportTest && !affirmation && softNo.has(s.id)) return false
    return s.signals.some(sig => signals.includes(sig as Signal))
  })
  if (eligible.length === 0) return null

  // Highest-priority signal she actually tapped, then cheapest within it.
  for (const signal of SIGNAL_PRIORITY) {
    if (!signals.includes(signal)) continue
    if (ANSWERED_BY_CARE_KIT.has(signal)) continue
    let forSignal = eligible.filter(s => s.signals.includes(signal))
    if (forSignal.length === 0) continue

    // The Rest Card is the one support with two voices for the same signal.
    // A mother with squares already marked is being shown evidence; a mother
    // with an empty board is being invited. Same destination, and getting the
    // greeting the wrong way round is worse than not showing it — "look what
    // you've done" on a blank board is not affirming.
    if (signal === 'doing well') {
      const wanted = hasRestSquares ? REST_CARD_MARKED : REST_CARD_EMPTY
      const match = forSignal.filter(s => s.name === wanted)
      // Fall through to whatever `doing well` row exists if the expected name
      // is not there — a renamed row should mean the other voice, not silence.
      if (match.length > 0) forSignal = match
    }

    // Least asked of her first: what is already hers, then free, then by
    // price, then by effort. Name last, so the same tap always gives the same
    // card — but by then it is only separating genuine equals.
    forSignal.sort((a, b) =>
      askLevel(a.link) - askLevel(b.link) ||
      (COST_ORDER[a.cost ?? ''] ?? UNKNOWN_COST) - (COST_ORDER[b.cost ?? ''] ?? UNKNOWN_COST) ||
      (EFFORT_ORDER[a.effort ?? ''] ?? UNKNOWN_EFFORT) - (EFFORT_ORDER[b.effort ?? ''] ?? UNKNOWN_EFFORT) ||
      a.name.localeCompare(b.name)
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


export interface SupportHistory {
  shownToday: boolean
  /** In cooldown: opened recently, or shown very recently. */
  cooling: Set<string>
  /** Shown repeatedly and never opened — a no she never had to say. */
  softNo: Set<string>
  /** Dismissed at any point, ever. */
  dismissed: Set<string>
}

/**
 * Readers the ordering needs. Injected so the ordering itself can be tested —
 * including the thing that is otherwise invisible: that nothing is read at all
 * when no tap maps to a signal.
 */
export interface SupportReaders {
  /** Null when the table isn't there yet. */
  loadHistory: () => Promise<SupportHistory | null>
  /** Null when Airtable is unreachable. */
  loadPool: () => Promise<SupportItem[] | null>
  /** True when anything in the last 24h says today is not the day. */
  checkSafety: () => Promise<boolean>
  /**
   * True when she has marked at least one square on her current Rest Card.
   * Only called on a `doing well` day, so it costs nothing the rest of the time.
   */
  hasRestSquares: () => Promise<boolean>
}

/**
 * The ordering, cheapest stop first.
 *
 * This runs inside every care kit and usually returns null, so the cost of
 * saying no matters more than the cost of saying yes:
 *
 *   1. map her taps          no IO at all
 *   2. her history           one read, and the once-a-day rule stops most days
 *   3. the library           cached, and picks the candidate
 *   4. safety                two reads, in parallel, only once there is
 *                            something to say no to
 *
 * Safety is last because it is the most expensive and the least often decisive
 * — but it still gates the return. Nothing is ever handed back without it
 * having run, and it is never skipped, including for the admin test flag.
 */
export async function runSupportDecision(
  input: {
    signals: Signal[]
    mood: string
    stage?: string | null
    isSwap: boolean
    supportTest?: boolean
  },
  readers: SupportReaders
): Promise<SupportSuggestion | null> {
  const { signals, mood, stage, isSwap, supportTest } = input

  // 1 — nothing to act on, and nothing read.
  if (isSwap) return null
  if (signals.length === 0) return null

  // 2 — her history. The once-a-day rule ends most days here.
  const history = await readers.loadHistory()
  if (history === null) return null
  if (!supportTest && history.shownToday) return null

  // 3 — the library, and the candidate.
  const pool = await readers.loadPool()
  if (pool === null) return null

  // Only read her Rest Card when a good day could actually use it. On every
  // other day this query never runs.
  const hasRestSquares = signals.includes('doing well' as Signal)
    ? await readers.hasRestSquares()
    : false

  const candidate = chooseSupport({
    signals, mood, stage, pool, isSwap: false,
    hasRestSquares,
    unsafe: false,                 // checked below, once there is a candidate
    shownToday: false,             // already handled
    cooling: history.cooling,
    softNo: history.softNo,
    dismissed: history.dismissed,
    supportTest,
  })
  if (!candidate) return null

  // 4 — safety, last but absolute. A candidate is not an answer until this
  //     has run and come back clean.
  if (await readers.checkSafety()) return null

  return candidate
}

/** Exported for tests only. */
export const __test = { SIGNAL_PRIORITY, COST_ORDER, stageMatches }

// ─── Exposed for the audit only ──────────────────────────────────────────────
// scripts/engine-audit.ts checks that nothing has drifted out from under the
// ordering: a signal no row answers, a Cost value Airtable allows but the sort
// has never heard of. Read-only aliases, so the audit cannot quietly become a
// second source of truth for any of them.
export const SIGNAL_PRIORITY_FOR_AUDIT: readonly Signal[] = SIGNAL_PRIORITY
export const ANSWERED_BY_CARE_KIT_FOR_AUDIT: ReadonlySet<Signal> = ANSWERED_BY_CARE_KIT
export const COST_ORDER_FOR_AUDIT: Readonly<Record<string, number>> = COST_ORDER
export const EFFORT_ORDER_FOR_AUDIT: Readonly<Record<string, number>> = EFFORT_ORDER
export const HARD_DAY_MOODS_FOR_AUDIT: ReadonlySet<string> = HARD_DAY_MOODS

/** Every signal, from the type, so the audit cannot fall behind the union. */
export const SUPPORT_SIGNALS_FOR_AUDIT: readonly Signal[] = [
  'overstimulated', 'sleep', 'body tension', 'body recovery', 'feeding pain',
  'mental load', 'household/partner', 'meals', 'isolation', 'identity',
  'doing well',
] as const
