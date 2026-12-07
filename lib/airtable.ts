/**
 * Airtable data layer — fetches Kindrest content (Moods, Indicators, Recommendations)
 * and keeps it in Next.js's server cache so we don't hammer the API on every request.
 *
 * Cache revalidates every 10 minutes. Force-refresh by calling revalidateTag('airtable').
 */

import { cache } from 'react'
import type { Recommendation, RegulationPhase, RegulationType, RestCardSquare } from './types'

const BASE_URL = 'https://api.airtable.com/v0'
const TOKEN = process.env.AIRTABLE_TOKEN
const BASE_ID = process.env.AIRTABLE_BASE_ID ?? 'appxPVr6mBatB2jjj'

/** Exact Airtable table name. Renaming the table in Airtable breaks the card. */
const REST_CARD_TABLE = 'Rest Card Squares'

// ─── Raw Airtable shapes ──────────────────────────────────────────────────────

interface AirtableRecord<T> {
  id: string
  createdTime: string
  fields: T
}

interface AirtableMoodFields {
  mood_id: number
  mood_label: string
  regulation_phase: string
  description: string
}

interface AirtableIndicatorFields {
  indicator_id: number
  mood_label: string
  label: string
  regulation_type: string
  description: string
}

interface AirtableRestSquareFields {
  '#': number
  label: string
  theme: string
  stage: string
  /** Added in Airtable after launch — absent on older rows, which means active. */
  active?: boolean
}

interface AirtableRecFields {
  rec_id: number
  title: string
  description: string
  regulation_type: string
  category: string
  capacity_level: string
  regulation_phase: string
  time_suggestion: string
  effort_level: string
  saveable: boolean
  retired?: boolean
}

// ─── Fetch helper ─────────────────────────────────────────────────────────────

/**
 * Fetch every row of a table, following Airtable's pagination.
 *
 * Airtable returns at most 100 records per page and signals more with an
 * `offset`. This used to read only the first page, which is silent truncation:
 * no error, no warning, just content that stops existing at row 101.
 */
/**
 * How long a table's rows are reused before Airtable is asked again, in seconds.
 *
 * Tables the founder edits by hand as live copy get a short window, so a change
 * shows up within a minute. Everything else keeps 10 minutes.
 *
 * ⚠️ On Vercel this cache outlives deployments: redeploying does NOT clear it.
 * With a 10-minute window, six new lines added to Care Kit Lines stayed invisible
 * through a fresh preview build, and it looked exactly like broken code.
 */
const REVALIDATE_SECONDS: Record<string, number> = {
  'Care Kit Lines': 60,
  'Rest Card Squares': 60,
}
const DEFAULT_REVALIDATE_SECONDS = 600

/**
 * Tables read fresh on every request, never from the cache.
 *
 * `active` on a Support Library row is the clinical sign-off gate: a row is
 * unreviewed until a human ticks it, and unticking is how a row is pulled.
 * With a revalidate window Next serves the stale copy while it refetches, so
 * the first check-in after any quiet period read the library as it was before
 * the edit — one pull, one tick, one retraction, delayed by a check-in. A
 * decision about what a mother is shown should take effect when it is made.
 *
 * The cost is one Airtable call per care-kit request, and getSupportLibrary is
 * wrapped in React's cache(), so it is one per request rather than one per
 * read. Seventeen rows on one page, far inside the rate limit.
 */
const ALWAYS_FRESH = new Set(['Support Library'])

async function fetchTable<T>(tableName: string): Promise<AirtableRecord<T>[]> {
  if (!TOKEN) {
    console.warn('[airtable] AIRTABLE_TOKEN not set — using empty data')
    return []
  }

  const records: AirtableRecord<T>[] = []
  let offset: string | undefined
  // Hard stop so a malformed offset can never spin forever. 20 pages = 2000 rows.
  for (let page = 0; page < 20; page++) {
    const url = new URL(`${BASE_URL}/${BASE_ID}/${encodeURIComponent(tableName)}`)
    if (offset) url.searchParams.set('offset', offset)

    const res = await fetch(url.toString(), {
      headers: { Authorization: `Bearer ${TOKEN}` },
      ...(ALWAYS_FRESH.has(tableName)
        ? { cache: 'no-store' as const }
        : { next: { revalidate: REVALIDATE_SECONDS[tableName] ?? DEFAULT_REVALIDATE_SECONDS } }),
    })

    if (!res.ok) {
      console.error(`[airtable] Failed to fetch ${tableName}: ${res.status}`)
      return records          // whatever we already have, rather than nothing
    }

    const data = await res.json()
    records.push(...(data.records ?? []))
    offset = data.offset
    if (!offset) return records
  }

  console.warn(`[airtable] ${tableName}: stopped after 20 pages — table may be truncated`)
  return records
}

// ─── Public API — cached with React cache() so one call per request ───────────

/**
 * Phases must keep at least this many live recs. The care kit serves 3 (2 on a
 * hard day), so below this the engine is padding from somewhere it shouldn't.
 */
const MIN_ACTIVE_PER_PHASE = 3

export const getRecommendations = cache(async (): Promise<Recommendation[]> => {
  const records = await fetchTable<AirtableRecFields>('Recommendations')

  // Retired recs are hidden, never deleted — recommendation_feedback rows
  // reference rec_id, and deleting a row would orphan a mother's history.
  //
  // The column is `retired`, not `active`, and that choice removes a trap.
  // Airtable leaves unticked checkboxes out of the response entirely, so with
  // an `active` column "unticked" and "column added after this row" look
  // identical — which is why getRestCardSquares has to probe whether any row
  // carries the field. Inverted, absent simply means live, which is already
  // correct for every row that predates the column. No probe needed.
  const live = records.filter(r => r.fields.rec_id != null && r.fields.retired !== true)

  const retiredCount = records.length - live.length
  if (retiredCount > 0) {
    // Counted per phase, because a phase can empty out while the total looks fine.
    const perPhase = new Map<string, number>()
    for (const r of live) {
      const phase = r.fields.regulation_phase
      if (phase) perPhase.set(phase, (perPhase.get(phase) ?? 0) + 1)
    }
    for (const [phase, n] of Array.from(perPhase.entries())) {
      if (n < MIN_ACTIVE_PER_PHASE) {
        console.warn(
          `[airtable] ⚠️  Phase "${phase}" has only ${n} live recommendation(s) — ` +
          `the care kit needs ${MIN_ACTIVE_PER_PHASE}. Untick 'retired' on some rows.`
        )
      }
    }
  }

  return live
    .map(r => ({
      id: r.id,
      rec_id: r.fields.rec_id,
      title: r.fields.title ?? '',
      description: r.fields.description ?? '',
      regulation_type: r.fields.regulation_type as RegulationType,
      category: r.fields.category ?? '',
      capacity_level: r.fields.capacity_level ?? 'Level 1',
      regulation_phase: r.fields.regulation_phase as RegulationPhase,
      time_suggestion: r.fields.time_suggestion ?? 'Anytime',
      effort_level: (r.fields.effort_level ?? 'Low') as 'Low' | 'Medium' | 'High',
      saveable: r.fields.saveable ?? false,
    }))
})

/**
 * The Rest Card's content source — the "Rest Card Squares" table.
 *
 * Labels are written by hand, in her own voice ("Drank water before coffee"),
 * and are rendered exactly as stored. Nothing here rewrites them.
 *
 * `active` gates whether a square can be dealt.
 *
 * ⚠️ Airtable omits an unticked checkbox from the response entirely, so a
 * retired square and a table with no `active` column look identical on the
 * wire: the field is simply absent. Reading `active ?? true` would therefore
 * make unticking do nothing, and reading `active === true` would empty the
 * board the moment the column was added but before anything was ticked.
 *
 * So decide per fetch: if no row anywhere carries the field, the column does
 * not exist and every square is active. If any row does, the column is in use
 * and absent means retired. That is correct before the column exists, correct
 * after it is fully ticked, and during the minutes in between it deals only
 * from what has been ticked so far.
 */
export const getRestCardSquares = cache(async (): Promise<RestCardSquare[]> => {
  const records = await fetchTable<AirtableRestSquareFields>(REST_CARD_TABLE)
  const columnExists = records.some(r => r.fields.active !== undefined)

  return records
    .map(r => ({
      id: r.id,
      number: r.fields['#'] ?? null,
      label: (r.fields.label ?? '').trim(),
      theme: (r.fields.theme ?? '').trim(),
      stage: (r.fields.stage ?? 'all').trim(),
      active: columnExists ? r.fields.active === true : true,
    }))
    .filter(s => s.label && s.theme)
})

interface AirtableCareKitLineFields {
  type?: string              // 'mood' | 'heart' | 'hard day done' | 'hard day leaving'
  mood?: string              // 'Overwhelmed' | 'Struggling' | 'Okay' | 'Good' | 'Thriving'
  'option she taps'?: string // heart rows only: the exact heart-screen option label
  text?: string
  active?: boolean
}

export type CareKitLineType =
  | 'mood' | 'heart' | 'done' | 'leaving' | 'bingo_headline' | 'bingo_detail'

export interface CareKitLine {
  type: CareKitLineType
  mood: string
  option: string
  text: string
  active: boolean
}

/**
 * Airtable `type` → line type. Anything unrecognised is dropped, never guessed.
 *
 * ⚠️ This used to treat every non-"heart" row as a mood line, so adding a new
 * kind of row to the table would have shown it as the header. Unknown types
 * must stay invisible until the code knows what they're for.
 */
function lineType(raw: string | undefined): CareKitLineType | null {
  const t = (raw ?? '').trim().toLowerCase()
  if (t === 'mood') return 'mood'
  if (t === 'heart') return 'heart'
  if (t === 'hard day done') return 'done'
  if (t === 'hard day leaving') return 'leaving'
  // Rest Card bingo. 'bingo detail' rows key a theme in "option she taps".
  if (t === 'bingo headline') return 'bingo_headline'
  if (t === 'bingo detail') return 'bingo_detail'
  return null
}

/**
 * The one line at the top of the care kit, written by the founder in the
 * "Care Kit Lines" table. Rendered exactly as stored; nothing generates or
 * rewrites it.
 *
 * Four kinds of row:
 *   mood              a few lines per mood that rotate
 *   heart             a response to one specific heart-screen option ("I feel
 *                     alone in this" → "You're not as alone as it feels.")
 *   hard day done     shown once when she taps Done on a hard day
 *   hard day leaving  shown as she heads home from a hard-day check-in
 * The two "hard day" types have no mood; they apply to Overwhelmed and Struggling.
 *
 * `active` uses the same rule as the Rest Card: Airtable omits an unticked
 * checkbox entirely, so if no row carries the field the column doesn't exist
 * and every row is active; if any row carries it, absent means retired.
 */
export const getCareKitLines = cache(async (): Promise<CareKitLine[]> => {
  const records = await fetchTable<AirtableCareKitLineFields>('Care Kit Lines')
  const columnExists = records.some(r => r.fields.active !== undefined)
  return records
    .map(r => ({
      type: lineType(r.fields.type),
      mood: (r.fields.mood ?? '').trim(),
      option: (r.fields['option she taps'] ?? '').trim(),
      text: (r.fields.text ?? '').trim(),
      active: columnExists ? r.fields.active === true : true,
    }))
    .filter((l): l is CareKitLine =>
      l.type !== null && !!l.text &&
      // mood and heart lines belong to a mood; hard-day and bingo lines don't
      (l.type === 'done' || l.type === 'leaving' ||
       l.type === 'bingo_headline' || l.type === 'bingo_detail' || !!l.mood))
})

interface AirtableSupportFields {
  Name?: string
  Signals?: string[]
  Kind?: string
  Mode?: string
  Cost?: string
  /** None | Low | Some — what taking this up costs her, apart from money. */
  Effort?: string
  Stage?: string[]
  'Hard day OK'?: boolean
  active?: boolean
  'Clinical Review'?: boolean
  Link?: string
  'Why it helps'?: string
  Notes?: string
}

export interface SupportItem {
  /** The Airtable record id. Stable, and what support_suggestions stores. */
  id: string
  name: string
  signals: string[]
  kind: string
  mode: string
  cost: string | null
  /** None | Low | Some. Ordering key, after cost. */
  effort: string | null
  stages: string[]
  hardDayOk: boolean
  clinicalReview: boolean
  link: string | null
  whyItHelps: string | null
}

/**
 * The Support Library.
 *
 * `active: r.fields.active === true` with **no probe**, unlike
 * getRestCardSquares and getCareKitLines. Those two ask whether any row carries
 * the field, so that a table predating the column still works — which means an
 * untouched table reads as all-active.
 *
 * That default is wrong here. A row in this table is unreviewed until a human
 * says otherwise, and some of them are clinical. Absent must mean hidden, and
 * the only way to guarantee that is to never infer. A missing tick is always
 * hidden, including on the day the column is added.
 *
 * Rows without a name or a link are dropped too: there is nothing to show her
 * and nowhere to send her.
 */
export const getSupportLibrary = cache(async (): Promise<SupportItem[]> => {
  const records = await fetchTable<AirtableSupportFields>('Support Library')

  return records
    .filter(r => r.fields.active === true)
    .map(r => ({
      id: r.id,
      name: (r.fields.Name ?? '').trim(),
      signals: (r.fields.Signals ?? []).map(s => s.trim()),
      kind: (r.fields.Kind ?? '').trim(),
      mode: (r.fields.Mode ?? '').trim(),
      cost: r.fields.Cost?.trim() || null,
      effort: r.fields.Effort?.trim() || null,
      stages: (r.fields.Stage ?? []).map(s => s.trim()),
      hardDayOk: r.fields['Hard day OK'] === true,
      clinicalReview: r.fields['Clinical Review'] === true,
      link: r.fields.Link?.trim() || null,
      whyItHelps: r.fields['Why it helps']?.trim() || null,
    }))
    .filter(s => s.name && s.link && s.signals.length > 0)
})

export const getMoods = cache(async () => {
  const records = await fetchTable<AirtableMoodFields>('Mood')
  return records
    .filter(r => r.fields.mood_id != null)
    .map(r => ({
      id: r.id,
      mood_id: r.fields.mood_id,
      mood_label: r.fields.mood_label,
      regulation_phase: r.fields.regulation_phase as RegulationPhase,
      description: r.fields.description,
    }))
    .sort((a, b) => a.mood_id - b.mood_id)
})

export const getIndicators = cache(async () => {
  const records = await fetchTable<AirtableIndicatorFields>('Indicators')
  return records
    .filter(r => r.fields.indicator_id != null)
    .map(r => ({
      id: r.id,
      indicator_id: r.fields.indicator_id,
      mood_label: r.fields.mood_label,
      label: r.fields.label,
      regulation_type: r.fields.regulation_type as RegulationType,
      description: r.fields.description,
    }))
})

// ─── Pre-filtering logic (Option B) ──────────────────────────────────────────
// Called server-side before we score or pass to Claude.
// Dramatically reduces the token footprint of each prompt.

export async function getFilteredRecommendations({
  regulationPhase,
  regulationTypes,
}: {
  regulationPhase: RegulationPhase
  regulationTypes?: RegulationType[]
}): Promise<Recommendation[]> {
  const all = await getRecommendations()

  // 1. Primary filter: only recs for the user's current phase
  let filtered = all.filter(r => r.regulation_phase === regulationPhase)

  // 2. Secondary filter: if we know specific need types, prefer matching recs
  //    but keep the full phase set as fallback so we always have enough options
  if (regulationTypes && regulationTypes.length > 0) {
    const typeMatched = filtered.filter(r =>
      regulationTypes.includes(r.regulation_type as RegulationType)
    )
    // Use type-matched if we have at least 3; otherwise fall back to full phase set
    if (typeMatched.length >= 3) filtered = typeMatched
  }

  return filtered
}
