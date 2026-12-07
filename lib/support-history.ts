/**
 * What she has already been offered, and what that should mean today.
 *
 * Pure, and deliberately in its own file: support-decision.ts imports Airtable,
 * which cannot be loaded outside Next, so anything living there cannot be
 * tested. Every cooldown decision used to live behind that wall, and the only
 * way to check one was to wait a fortnight. Waiting is how a permanent soft no
 * survived unnoticed for as long as it did.
 *
 * A flat 14-day cooldown treated every outcome the same, which it should not:
 * a mother who tapped through to a thing and set it up does not need it again
 * soon, but one who scrolled past it on a bad Tuesday might welcome it on a
 * better Thursday.
 *
 * The once-a-day rule is the real throttle, so none of this has to be strict.
 * It only has to stop one card becoming wallpaper.
 */

import type { SupportHistory } from '@/lib/support-policy'
import { dayKey, daysAgoKey, type Zone } from '@/lib/days'

/** She went and looked. She has it; do not offer it again for a while. */
const OPENED_COOLDOWN_DAYS = 14
/** Shown and not acted on. Maybe the moment was wrong, so come back sooner. */
const SHOWN_COOLDOWN_DAYS = 5
/** Shown this often and never opened is a no she never had to say out loud. */
const MAX_UNOPENED_SHOWS = 3
/**
 * How long that unspoken no is honoured before the row may come round again.
 *
 * It used to be forever, and forever was wrong. Each row retiring after three
 * unopened shows meant the whole signal retiring after three rounds — about
 * thirteen days of the same barrier — and then going silent permanently. The
 * mother it failed hardest is the one it should serve best: the one whose
 * mental load is heavy every single day, who keeps naming it and after a
 * fortnight is answered by nothing, ever again, on the one thing she keeps
 * naming.
 *
 * Two months is long enough not to nag and short enough that a season of her
 * life can change. A dismissal — her saying no out loud — stays permanent,
 * because that one she actually chose.
 */
const SOFT_NO_DAYS = 60

/**
 * The rows, turned into what they should mean today.
 *
 * Split out from the query so the cooldowns can be tested without Supabase and
 * without waiting a fortnight. Every decision about what she has already been
 * offered lives here.
 */
export function historyFrom(
  data: { support_id: string; action: string; created_at: string }[],
  zone: Zone,
): SupportHistory {
  const today = dayKey(new Date(), zone)
  const openedCutoff = daysAgoKey(OPENED_COOLDOWN_DAYS, zone)
  const shownCutoff = daysAgoKey(SHOWN_COOLDOWN_DAYS, zone)
  const softNoCutoff = daysAgoKey(SOFT_NO_DAYS, zone)

  const history: SupportHistory = {
    shownToday: false,
    cooling: new Set(),
    softNo: new Set(),
    dismissed: new Set(),
  }

  const shows = new Map<string, number>()
  /** The latest day each row was shown, for expiring the soft no. */
  const lastShown = new Map<string, string>()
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
      // Newest first, so the first show seen for a row is its latest.
      if (!lastShown.has(id)) lastShown.set(id, day)
    }
  }

  // Counted after the loop, because a single pass cannot know whether an
  // earlier show was followed by an open later in the list.
  for (const [id, count] of Array.from(shows.entries())) {
    if (count < MAX_UNOPENED_SHOWS) continue
    if (everOpened.has(id)) continue
    // Expired, not retired: once nothing has been shown for SOFT_NO_DAYS
    // the row is eligible again, so the signal does not die.
    if ((lastShown.get(id) ?? '') >= softNoCutoff) history.softNo.add(id)
  }

  return history

  return history
}
