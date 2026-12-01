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
import { getSupportLibrary, type SupportItem } from '@/lib/airtable'
import { chooseSupport, type SupportSuggestion } from '@/lib/support-policy'
import { signalsFromLabels } from '@/lib/mock-data'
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

/** The shell: gathers what the policy needs, then applies it. */
export async function decideSupport(
  input: DecideSupportInput
): Promise<SupportSuggestion | null> {
  const { userId, mood, selectedIndicators, checkinId, stage, zone, supportTest } = input

  if (checkinId) return null
  const signals = signalsFromLabels(selectedIndicators ?? [])
  if (signals.length === 0) return null
  if (!supabaseAdmin) return null

  if (await recentlyUnsafe(userId, zone)) return null

  const history = await loadHistory(userId, zone)
  if (history === null) return null          // table missing — degrade silently

  let pool: SupportItem[]
  try {
    pool = await getSupportLibrary()
  } catch (err) {
    console.error('[support] library unavailable:', err instanceof Error ? err.message : err)
    return null
  }

  return chooseSupport({
    signals, mood, stage, pool,
    isSwap: false,
    unsafe: false,
    shownToday: history.shownToday,
    recent: history.recent,
    dismissed: history.dismissed,
    supportTest,
  })
}


/**
 * Anything in the last 24 hours that says today is not the day.
 *
 * Reads what she wrote rather than what she tapped, because the care-kit
 * request carries no free text. assessSafety runs here on the server; its four
 * other call sites all run in the browser on text she has just typed.
 */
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

interface History {
  shownToday: boolean
  /** Shown in the last 14 days. */
  recent: Set<string>
  /** Dismissed at any point, ever. */
  dismissed: Set<string>
}

/** Null means the table isn't there yet — the caller then offers nothing. */
async function loadHistory(userId: string, zone: Zone): Promise<History | null> {
  if (!supabaseAdmin) return null

  const since = daysAgoKey(14, zone)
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
  const history: History = { shownToday: false, recent: new Set(), dismissed: new Set() }

  for (const row of data ?? []) {
    const day = dayKey(row.created_at as string, zone)
    if (row.action === 'dismissed') history.dismissed.add(row.support_id)
    if (row.action === 'shown') {
      if (day === today) history.shownToday = true
      if (day >= since) history.recent.add(row.support_id)
    }
  }
  return history
}

/** Exported for tests only. */
