/**
 * Whether to offer her one piece of outside support, and which.
 *
 * Runs server-side at care-kit time, after scoring. Returns at most one
 * support, or null — and null is the right answer most of the time. This is the
 * first thing in Kindrest that points a mother outside the app, so every rule
 * here exists to make it rare, relevant, and never shown on a day she cannot
 * take it.
 *
 * It records nothing. A row in `support_suggestions` means the card was on her
 * screen, and that only happens when the client says so.
 */

import { supabaseAdmin } from '@/lib/supabase'
import { getSupportLibrary } from '@/lib/airtable'
import { runSupportDecision, type SupportSuggestion, type SupportHistory } from '@/lib/support-policy'
import { signalsFromLabels } from '@/lib/mock-data'
import { withJournalPrompt } from '@/lib/journal-prompts'
import { assessSafety } from '@/lib/safety'
import { dayKey, daysAgoKey, type Zone } from '@/lib/days'
import { isMissingTable } from '@/lib/pg-errors'


export interface DecideSupportInput {
  userId: string
  /** Stored vocabulary: overwhelmed | struggling | okay | good | thriving. */
  mood: string
  /** Every label she tapped, all three screens. */
  selectedIndicators: string[]
  /** Present when this is a "Something else" swap rather than a new check-in. */
  checkinId?: string | null
  /** Her motherhood stage, or null when we don't know it. */
  stage?: string | null
  /** Her timezone, so "today" is hers. Null falls back to UTC. */
  zone?: Zone
  /** Admin-only: skip the once-a-day and 14-day rules. Never safety. */
  supportTest?: boolean
}

/**
 * Fill a `{name}` slot from her support circle.
 *
 * Same convention as the Rest Card's bingo copy, so a founder writing a line
 * in Airtable only has to learn it once. "Ask {name}" becomes "Ask Maya".
 *
 * Rotates by day so it is stable within a check-in but does not settle on one
 * person forever. Deliberately does not choose by relationship: nobody fills
 * in "best for", and choosing by label picked the husband four times out of
 * five, which lands badly for a mother whose partner is part of what is heavy.
 * That reasoning is already written down in peopleLines().
 *
 * With no circle, the slot and any comma before it are removed rather than
 * leaving a hole or dropping the card.
 */
function fillName(line: string | null, circle: string[], dayIndex: number): string | null {
  if (!line) return null
  if (!line.includes('{name}')) return line
  if (circle.length === 0) {
    return line.replace(/,?\s*\{name\}/g, '').replace(/\s+([.!?,])/g, '$1').trim()
  }
  return line.replace(/\{name\}/g, circle[dayIndex % circle.length])
}

/** Her circle's names, for the slot above. */
async function loadCircle(userId: string): Promise<string[]> {
  if (!supabaseAdmin) return []
  const { data, error } = await supabaseAdmin
    .from('user_profiles')
    .select('support_people')
    .eq('user_id', userId)
    .maybeSingle()
  if (error || !data?.support_people) return []
  return (data.support_people as { name?: string }[])
    .map(p => (p?.name ?? '').trim())
    .filter(Boolean)
}

/**
 * The shell: binds the real readers to the ordering in support-policy.ts.
 *
 * Every read is lazy — the ordering decides whether to call them, and on most
 * days it calls none.
 */
export async function decideSupport(
  input: DecideSupportInput
): Promise<SupportSuggestion | null> {
  const { userId, mood, selectedIndicators, checkinId, stage, zone, supportTest } = input

  if (!supabaseAdmin) return null

  const chosen = await runSupportDecision(
    {
      signals: signalsFromLabels(selectedIndicators ?? []),
      mood,
      stage,
      isSwap: Boolean(checkinId),
      supportTest,
    },
    {
      loadHistory: () => loadHistory(userId, zone),
      loadPool: async () => {
        try {
          return await getSupportLibrary()
        } catch (err) {
          console.error('[support] library unavailable:', err instanceof Error ? err.message : err)
          return null
        }
      },
      checkSafety: () => recentlyUnsafe(userId, zone),
      hasRestSquares: () => hasRestSquares(userId),
    }
  )
  if (!chosen) return null

  // A card that sends her to the journal takes the question with it, so the
  // page opens on something to answer rather than a blank box and a shuffle.
  const withPrompt = withJournalPrompt(chosen)

  // Only now, once there is a card, is it worth reading her circle.
  if (!withPrompt.whyItHelps?.includes('{name}')) return withPrompt
  const circle = await loadCircle(userId)
  const dayIndex = Math.floor(Date.now() / 86_400_000)
  return { ...withPrompt, whyItHelps: fillName(withPrompt.whyItHelps, circle, dayIndex) }
}


/**
 * Anything in the last 24 hours that says today is not the day.
 *
 * Reads what she wrote rather than what she tapped, because the care-kit
 * request carries no free text. assessSafety runs here on the server; its four
 * other call sites all run in the browser on text she has just typed.
 */
/**
 * Has she marked anything on her current Rest Card?
 *
 * Decides which of the two Rest Card rows she sees — the one that shows her
 * what she has already done, or the one that invites her in. Only called on a
 * `doing well` day.
 *
 * Fails to `false`, which is the invitation. A missing table or a dropped
 * query should never produce "look what you've done" over a blank board.
 */
async function hasRestSquares(userId: string): Promise<boolean> {
  if (!supabaseAdmin) return false
  try {
    const { data: card, error: cardErr } = await supabaseAdmin
      .from('rest_cards')
      .select('id')
      .eq('user_id', userId)
      .eq('status', 'active')
      .order('cycle_start', { ascending: false })
      .limit(1)
      .maybeSingle()
    if (cardErr || !card) return false

    const { count, error } = await supabaseAdmin
      .from('rest_card_squares')
      .select('id', { count: 'exact', head: true })
      .eq('card_id', card.id)
      .eq('status', 'done')
    if (error) return false
    return (count ?? 0) > 0
  } catch (err) {
    if (!isMissingTable(err as Parameters<typeof isMissingTable>[0])) {
      console.error('[support] rest card check failed:', err instanceof Error ? err.message : err)
    }
    return false
  }
}

async function recentlyUnsafe(userId: string, zone: Zone): Promise<boolean> {
  if (!supabaseAdmin) return true          // cannot check, so do not offer
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()

  try {
    const [journal, glimmer] = await Promise.all([
      supabaseAdmin
        .from('journal_entries')
        .select('content')
        .eq('user_id', userId)
        .gte('created_at', since),
      supabaseAdmin
        .from('glimmers')
        .select('body, mood_signal, entry_date')
        .eq('user_id', userId)
        .gte('created_at', since),
    ])

    for (const row of journal.data ?? []) {
      if (assessSafety(row.content ?? '') !== 'none') return true
    }

    const today = dayKey(new Date(), zone)
    for (const row of glimmer.data ?? []) {
      if (assessSafety(row.body ?? '') !== 'none') return true
      if (row.mood_signal === 'heavy' && row.entry_date === today) return true
    }
    return false
  } catch (err) {
    // Erring toward silence: if we cannot tell whether she is okay, say nothing.
    console.error('[support] safety read failed:', err instanceof Error ? err.message : err)
    return true
  }
}

/**
 * What she has already been offered, and what that should mean today.
 *
 * A flat 14-day cooldown treated every outcome the same, which it should not:
 * a mother who tapped through to a thing and set it up does not need it again
 * soon, but one who scrolled past it on a bad Tuesday might welcome it on a
 * better Thursday. These three outcomes are already recorded; now they are
 * used.
 *
 * The once-a-day rule is the real throttle, so this does not have to be
 * strict. It only has to stop one card becoming wallpaper.
 *
 * Null means the table isn't there yet — the caller then offers nothing.
 */

/** She went and looked. She has it; do not offer it again for a while. */
const OPENED_COOLDOWN_DAYS = 14
/** Shown and not acted on. Maybe the moment was wrong, so come back sooner. */
const SHOWN_COOLDOWN_DAYS = 5
/** Shown this often and never opened is a no she never had to say out loud. */
const MAX_UNOPENED_SHOWS = 3

async function loadHistory(userId: string, zone: Zone): Promise<SupportHistory | null> {
  if (!supabaseAdmin) return null

  const { data, error } = await supabaseAdmin
    .from('support_suggestions')
    .select('support_id, action, created_at')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(500)

  if (error) {
    if (isMissingTable(error)) {
      // supabase/support-suggestions.sql hasn't been run. Offering a support
      // with no way to record it would break every rule that depends on the
      // record, so offer nothing until the table exists.
      console.warn('[support] support_suggestions missing — no support offered')
      return null
    }
    console.error('[support] history read failed:', error.message)
    return null
  }

  const today = dayKey(new Date(), zone)
  const openedCutoff = daysAgoKey(OPENED_COOLDOWN_DAYS, zone)
  const shownCutoff = daysAgoKey(SHOWN_COOLDOWN_DAYS, zone)

  const history: SupportHistory = {
    shownToday: false,
    cooling: new Set(),
    softNo: new Set(),
    dismissed: new Set(),
  }

  const shows = new Map<string, number>()
  const everOpened = new Set<string>()

  for (const row of data ?? []) {
    const id = row.support_id as string
    const day = dayKey(row.created_at as string, zone)

    if (row.action === 'dismissed') history.dismissed.add(id)

    if (row.action === 'opened') {
      everOpened.add(id)
      if (day >= openedCutoff) history.cooling.add(id)
    }

    if (row.action === 'shown') {
      shows.set(id, (shows.get(id) ?? 0) + 1)
      if (day === today) history.shownToday = true
      if (day >= shownCutoff) history.cooling.add(id)
    }
  }

  // Counted after the loop, because a single pass cannot know whether an
  // earlier show was followed by an open later in the list.
  for (const [id, count] of Array.from(shows.entries())) {
    if (count >= MAX_UNOPENED_SHOWS && !everOpened.has(id)) history.softNo.add(id)
  }

  return history
}

/** Exported for tests only. */
