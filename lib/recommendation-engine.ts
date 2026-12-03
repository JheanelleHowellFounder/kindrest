/**
 * Recommendation Engine — Option B implementation
 *
 * Flow:
 *   1. Airtable data is pre-filtered by regulation_phase + regulation_type
 *      (done in lib/airtable.ts → getFilteredRecommendations)
 *   2. This engine scores the pre-filtered set and returns the top N
 *   3. The top N are passed to Claude with user context for warm framing
 *
 * Scoring factors:
 *   1. Effort alignment  — match user's current capacity
 *   2. Capacity level    — match time available
 *   3. User preferences  — boost categories they've liked, down-rank avoided ones
 *   4. Feedback weight   — boost recs this user has rated highly before
 *   5. Novelty penalty   — avoid repeating recent recs
 *   6. Signals           — what she actually tapped (see SIGNAL_TARGETS)
 */

import type {
  Recommendation, MoodLabel, TimeAvailable, RegulationPhase, SupportSignal, RegulationType,
} from './types'

// ─── Maps ────────────────────────────────────────────────────────────────────

export const PHASE_MAP: Record<string, RegulationPhase> = {
  // App internal labels  →  Airtable regulation_phase
  overwhelmed: 'Contain',
  struggling:  'Stabilize',
  okay:        'Maintain',
  good:        'Expand',
  thriving:    'Anchor',
}

const TIME_LEVEL_MAP: Record<TimeAvailable, number[]> = {
  '2_minutes':       [1],
  '5_minutes':       [1, 2],
  '10_minutes':      [1, 2],
  '15_plus_minutes': [1, 2, 3, 4],
}

/**
 * What she tapped → the kind of care kit item that answers it.
 *
 * This is the join the engine was missing. The check-in already asks her about
 * her mind, her body and her heart, maps each tap to a signal, and then the
 * scorer never looks at it — so a tap that says something specific reached the
 * right recommendation only by luck.
 *
 * `overstimulated` first, deliberately, because it is the clearest case. All
 * three of its taps ("I can't seem to slow my mind down", "I'm touched out",
 * "Feeling reactive") are Struggling days, which means the pool is Stabilize,
 * and Stabilize holds exactly the right answer: #9 "Lower the noise", Sensory /
 * Environment Reset. Today it competes on level terms with "Spend 5 minutes
 * coloring". It should not.
 *
 * Deliberately a map in code, not an Airtable column. It is a rule about which
 * kind of thing answers which feeling, not content — and it belongs where it can
 * be tested.
 */
export const SIGNAL_TARGETS: Partial<Record<SupportSignal, {
  types: RegulationType[]
  categories: string[]
}>> = {
  overstimulated: { types: ['Sensory'], categories: ['Environment Reset'] },

  // Founder-chosen, 3 December 2026, for the three taps that were reaching
  // nothing on a hard day: "I'm completely on autopilot", "I feel disconnected
  // from myself", "I feel like I'm failing". Her answer was slow down, write it
  // down, come back to yourself — so Identity recs and anything reflective.
  // In Contain that is #32 "Name one thing that is still yours" and #30 "Write
  // one compassionate sentence to yourself".
  identity: { types: ['Identity'], categories: ['Reflection'] },

  // Also founder-chosen, for "I'm tight and sore all over", "Headache or
  // physical discomfort" and "I can feel the stress in my body". Her answer
  // was gentle stretching, which is #7 and #45 in Stabilize. In Contain there
  // is no movement rec, so the Physical type carries it: #36 "Feel the ground
  // hold you", #37 "Close your eyes for 90 seconds".
  'body tension': { types: ['Physical'], categories: ['Movement'] },

  // The largest signal in the app — 10 taps, from "Mind feels foggy" to "I
  // can't remember the last time I felt on top of things". The answer is to
  // put something down or get it out of her head, which is what the Mental
  // recs do, plus Practical Support for the ones that actually remove a task.
  'mental load': { types: ['Mental'], categories: ['Practical Support'] },

  // Connection recs, and these are the ones peopleLines() injects her own
  // people's names onto — so "Text someone safe" arrives as "Nik might be good
  // for this". A mother who says she feels alone should not be handed a
  // stranger's advice.
  isolation: { types: ['Relational'], categories: ['Connection'] },

  // Nothing in a care kit fixes no sleep, and pretending otherwise would be a
  // lie. What it can do is give her rest that is not sleep: lie down, close
  // your eyes, be horizontal for a minute. The support card still points her
  // at her village for the actual help.
  sleep: { types: ['Physical'], categories: ['Rest'] },
}

/**
 * Signals the care kit deliberately does not route, and why.
 *
 * Not an oversight, and not the same thing as being unanswered — the support
 * card answers both of these well. Routing them would mean boosting a
 * recommendation that does not actually answer her, which is the failure we
 * spent two days removing.
 */
export const NOT_ROUTED: Partial<Record<SupportSignal, string>> = {
  meals: 'The care kit has no recommendation about eating or food. Meal Train and Give InKind answer this on the support card.',
  'household/partner': 'One tap, and the kit holds nothing that takes a task off her plate. Maple and Give InKind answer it.',
  'feeding pain': 'No tap maps to this signal, so a mother cannot reach it at all.',
  'body recovery': 'No tap maps to this signal, so a mother cannot reach it at all.',
  'doing well': 'Not a barrier, so there is nothing to lower. The Expand and Anchor pools already answer a good day — savour it, celebrate it, mark it. This signal exists for the support slot, which points her at her own Rest Card.',
}

/**
 * Big enough to decide a tie between equally-scoring recs, small enough that it
 * never outranks the capacity gate. Both together (0.75) beat the largest
 * single competing factor, so a rec that answers her signal on both counts wins
 * its pool — but only from inside the set she actually has time for.
 */
const SIGNAL_TYPE_BOOST = 0.45
const SIGNAL_CATEGORY_BOOST = 0.3

type EffortFilter = 'low' | 'low_medium' | 'any'

const EFFORT_MAP: Record<string, EffortFilter> = {
  overwhelmed: 'low',
  struggling:  'low',
  okay:        'low_medium',
  good:        'any',
  thriving:    'any',
}

// ─── Types ───────────────────────────────────────────────────────────────────

export interface FeedbackWeight {
  rec_id: number
  avg_rating: number   // 1–3 scale (skip / save / did_it)
  usage_count: number
}

export interface UserPreferences {
  preferred_categories?: string[]
  avoided_categories?: string[]
  preferred_effort?: string
  strong_regulation_types?: string[]
}

export interface JournalContext {
  whatHelps?: string[]          // phrases from journal_profile.what_helps
  recurringTriggers?: string[]  // phrases from journal_profile.recurring_triggers
}

export interface ScoredRecommendation extends Recommendation {
  score: number
}

// ─── Text matching helpers ───────────────────────────────────────────────────

const STEM_LEN = 6

// Splits a phrase into lowercase words and truncates each to a fixed-length
// stem, so word variants (connecting/connection, reflecting/reflection)
// still match without a full stemming library.
function stems(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter(w => w.length >= 4)
    .map(w => w.slice(0, STEM_LEN))
}

// ─── Scoring ─────────────────────────────────────────────────────────────────

/**
 * Score a pre-filtered set of recommendations.
 * Receives only recs already narrowed to the right phase (+ types) — so we
 * never send irrelevant content to Claude.
 */
export function scoreRecommendations(
  mood: string,
  timeAvailable: TimeAvailable,
  candidates: Recommendation[],
  feedbackWeights: FeedbackWeight[] = [],
  recentlyUsedIds: number[] = [],
  userPrefs: UserPreferences = {},
  journalContext: JournalContext = {},
  signals: SupportSignal[] = []
): ScoredRecommendation[] {
  const allowedLevels = TIME_LEVEL_MAP[timeAvailable] ?? [1, 2]
  const effortFilter = EFFORT_MAP[mood] ?? 'any'
  const weightMap = new Map(feedbackWeights.map(w => [w.rec_id, w]))

  // Normalize journal phrases once for cheap substring matching below
  const whatHelpsLower = (journalContext.whatHelps ?? []).map(p => p.toLowerCase())

  // What she tapped, collapsed to the kinds of thing that answer it. Signals
  // with no entry in SIGNAL_TARGETS contribute nothing, which is the honest
  // default — a signal we have not thought about should not nudge the scoring.
  const wantedTypes = new Set<string>()
  const wantedCategories = new Set<string>()
  for (const s of signals) {
    const t = SIGNAL_TARGETS[s]
    if (!t) continue
    t.types.forEach(x => wantedTypes.add(x))
    t.categories.forEach(x => wantedCategories.add(x))
  }

  return candidates
    .map((rec): ScoredRecommendation => {
      let score = 0

      // 1. Capacity level match
      const level = parseInt(rec.capacity_level.replace('Level ', '')) || 1
      const fitsCapacity = allowedLevels.includes(level)
      if (fitsCapacity) {
        score += 0.5
      } else {
        score -= 0.4
      }

      // 2. Effort alignment
      const effort = rec.effort_level
      if (effortFilter === 'low' && effort === 'Low') score += 0.4
      else if (effortFilter === 'low_medium' && (effort === 'Low' || effort === 'Medium')) score += 0.3
      else if (effortFilter === 'any') score += 0.1
      else score -= 0.3   // high effort when low capacity

      // 3. User preference boost / penalty
      if (userPrefs.preferred_categories?.includes(rec.category)) score += 0.4
      if (userPrefs.avoided_categories?.includes(rec.category)) score -= 0.5
      if (userPrefs.preferred_effort === rec.effort_level) score += 0.2

      // 3b. Regulation type affinity — boost recs matching types she engages with most
      if (userPrefs.strong_regulation_types?.includes(rec.regulation_type)) score += 0.3

      // 4. Historical feedback weight (1–3 scale: skip/save/did_it)
      const weight = weightMap.get(rec.rec_id)
      if (weight && weight.usage_count > 0) {
        // normalise 1–3 to -0.4 to +0.4
        const boost = ((weight.avg_rating - 2) / 2) * 0.4
        score += boost
      }

      // 5. Novelty — penalise recently used
      const recencyIdx = recentlyUsedIds.indexOf(rec.rec_id)
      if (recencyIdx !== -1) {
        score -= 0.3 * (1 - recencyIdx / Math.max(recentlyUsedIds.length, 1))
      }

      // 6. Journal-derived signal — boost recs that match what she's written
      // helps her. Uses word-stem matching (first 6 chars of each word) so
      // variants like "connecting" still match "connection".
      if (whatHelpsLower.length > 0) {
        const catStems  = stems(rec.category)
        const typeStems = stems(rec.regulation_type)
        const targetStems = [...catStems, ...typeStems]
        const matches = whatHelpsLower.some(phrase =>
          stems(phrase).some(phraseStem => targetStems.includes(phraseStem))
        )
        if (matches) score += 0.25
      }

      // 7. Signals — the kind of thing that answers what she actually tapped.
      //
      // Gated twice, both deliberately:
      //
      // `fitsCapacity` — answering her feeling must never hand her a
      // ten-minute practice when she said she has two minutes. The right kind
      // of thing is worthless if she cannot do it.
      //
      // `!avoided` — a signal is inferred from a tap; an avoided category is
      // her telling us directly. When they disagree she wins. Without this the
      // boost (0.75) would override the avoided penalty (-0.5) and keep
      // offering her the thing she has already said no to.
      const avoided = userPrefs.avoided_categories?.includes(rec.category) ?? false
      if (fitsCapacity && !avoided) {
        if (wantedTypes.has(rec.regulation_type)) score += SIGNAL_TYPE_BOOST
        if (wantedCategories.has(rec.category)) score += SIGNAL_CATEGORY_BOOST
      }

      return { ...rec, score }
    })
    .sort((a, b) => b.score - a.score)
}

/**
 * Returns top N recommendations from a pre-filtered, scored set.
 * Use this in the API route after calling getFilteredRecommendations().
 */
export function pickTopN(
  mood: string,
  timeAvailable: TimeAvailable,
  candidates: Recommendation[],
  n = 3,
  feedbackWeights: FeedbackWeight[] = [],
  recentlyUsedIds: number[] = [],
  userPrefs: UserPreferences = {},
  journalContext: JournalContext = {},
  signals: SupportSignal[] = []
): Recommendation[] {
  const scored = scoreRecommendations(
    mood, timeAvailable, candidates, feedbackWeights, recentlyUsedIds, userPrefs, journalContext, signals
  )
  return scored.slice(0, n)
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

export function getMoodPhase(mood: string): RegulationPhase {
  return PHASE_MAP[mood.toLowerCase()] ?? 'Maintain'
}

// Keep legacy export for any existing references
export function generateCareKit(
  mood: MoodLabel,
  timeAvailable: TimeAvailable,
  candidates?: Recommendation[]
): Recommendation[] {
  if (!candidates || candidates.length === 0) return []
  return pickTopN(mood, timeAvailable, candidates)
}
