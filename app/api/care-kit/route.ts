/**
 * POST /api/care-kit
 *
 * Accepts a user's check-in state, fetches pre-filtered recommendations from
 * Airtable, scores them, and picks the one line that sits at the top of the kit.
 *
 * Request body:
 *   {
 *     mood: string                     // 'overwhelmed' | 'struggling' | 'okay' | 'good' | 'thriving'
 *     timeAvailable: string            // '2_minutes' | '5_minutes' | '10_minutes' | '15_plus_minutes'
 *     selectedIndicators: string[]     // every label she tapped, all three screens
 *     emotionalIndicators?: string[]   // just the heart-screen taps, in the order she tapped them
 *     regulationTypes: string[]        // derived types (e.g. ["Emotional", "Mental"])
 *     userId?: string                  // optional — enables personalisation
 *     excludedIds?: number[]           // shown already — skipped on "Something else"
 *     checkinId?: string               // sent back on "Something else" so it stays ONE check-in
 *   }
 *
 * Response:
 *   {
 *     recommendations: Recommendation[]  // 2 on hard days, 3 otherwise
 *     header: string                     // one hand-written line, or '' if unavailable
 *     people: Record<number, string>     // rec_id → "Maya or Tasha might be good for this."
 *     showedUp: { done, leaving } | null // hard days only
 *     checkinId: string | null           // the check-in this kit belongs to
 *     isNewCheckin: boolean              // false on "Something else"
 *   }
 *
 * ⚠️ The header used to be written by Claude on every check-in: 55–70 words that
 * restated her selections, listed the suggestions, used em dashes in every run,
 * and named her support circle only some of the time. It is now chosen from the
 * founder's "Care Kit Lines" table. Don't reintroduce a generated header here;
 * edit the table instead.
 */

import { NextRequest, NextResponse } from 'next/server'
import { getFilteredRecommendations, getCareKitLines } from '@/lib/airtable'
import { pickTopN, getMoodPhase } from '@/lib/recommendation-engine'
import { supabaseAdmin } from '@/lib/supabase'
import { requireUser } from '@/lib/auth-server'
import { recordCheckin } from '@/lib/checkins'
import { decideSupport } from '@/lib/support-decision'
import { POLICY_VERSION, HARD_DAY_MOODS } from '@/lib/support-policy'
import { isJournalLink, worthCarryingToJournal, withKitQuestion } from '@/lib/journal-prompts'
import { ADMIN_EMAILS } from '@/lib/admin'
import { signalsFromLabels } from '@/lib/mock-data'
import type { RegulationType, Recommendation } from '@/lib/types'


export async function POST(req: NextRequest) {
  try {
    const body = await req.json()
    const {
      mood,
      timeAvailable,
      selectedIndicators = [],
      emotionalIndicators = [],
      regulationTypes = [],
      userId,
      excludedIds = [],
      checkinId = null,
      supportTest = false,
    } = body as {
      mood: string
      timeAvailable: string
      selectedIndicators: string[]
      emotionalIndicators?: string[]
      regulationTypes: RegulationType[]
      userId?: string
      excludedIds?: number[]
      checkinId?: string | null
      supportTest?: boolean
    }

    if (!mood || !timeAvailable) {
      return NextResponse.json({ error: 'mood and timeAvailable are required' }, { status: 400 })
    }

    // When a userId is supplied, verify the requester owns that account.
    // This prevents one user from fetching or writing data for another user's id.
    // Kept, not discarded: the support-test check below needs the same answer,
    // and asking Supabase a second time cost a measured ~340ms for a fact we
    // already had.
    let requester: Awaited<ReturnType<typeof requireUser>> = null
    if (userId) {
      requester = await requireUser(req)
      if (!requester || requester.id !== userId) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
      }
    }

    const regulationPhase = getMoodPhase(mood)

    // ── Steps 1 and 2: everything that can be fetched at once ──────────────
    // The Airtable candidates, her feedback history and her three profile rows
    // do not depend on one another. They used to run one after the other, for
    // no reason beyond the order they were written in.
    const personalised = Boolean(userId && supabaseAdmin)

    let feedbackWeights: { rec_id: number; avg_rating: number; usage_count: number }[] = []
    let userPrefs: {
      preferred_categories?: string[]
      avoided_categories?: string[]
      preferred_effort?: string
      total_checkins?: number
    } = {}
    let recentlyUsedIds: number[] = []
    let supportPeople: { name: string; relationship: string }[] = []
    let journalContext: { recurring_triggers?: string[]; what_helps?: string[] } = {}
    /** Both ride along on the profile rows rather than taking a trip each. */
    let zone: string | null = null
    let stage: string | null = null

    const [candidates, feedbackRes, profileRes] = await Promise.all([
      getFilteredRecommendations({
        regulationPhase,
        regulationTypes: regulationTypes.length > 0 ? regulationTypes : undefined,
      }),
      personalised
        ? supabaseAdmin!
            .from('recommendation_feedback')
            .select('rec_id, rating')
            .eq('user_id', userId)
            .order('created_at', { ascending: false })
            .limit(50)
        : Promise.resolve({ data: null }),
      personalised
        ? Promise.all([
            // `timezone` rides along: getUserZone read the same row of the same
            // table a moment later, for one column.
            supabaseAdmin!
              .from('user_preference_profile')
              .select('preferred_categories, avoided_categories, preferred_effort, strong_regulation_types, total_checkins, timezone')
              .eq('user_id', userId)
              .single(),
            // So does `motherhood_stage`, for getStage.
            supabaseAdmin!
              .from('user_profiles')
              .select('support_people, motherhood_stage')
              .eq('user_id', userId)
              .single(),
            supabaseAdmin!
              .from('journal_profile')
              .select('what_helps, recurring_triggers')
              .eq('user_id', userId)
              .single(),
          ])
        : Promise.resolve(null),
    ])

    if (personalised) {
      const feedback = feedbackRes.data

      if (feedback && feedback.length > 0) {
        const weightMap = new Map<number, { sum: number; count: number }>()
        feedback.forEach(f => {
          const existing = weightMap.get(f.rec_id) ?? { sum: 0, count: 0 }
          weightMap.set(f.rec_id, { sum: existing.sum + f.rating, count: existing.count + 1 })
        })
        feedbackWeights = Array.from(weightMap.entries()).map(([rec_id, { sum, count }]) => ({
          rec_id,
          avg_rating: sum / count,
          usage_count: count,
        }))

        // Recently used (last 15 unique rec ids)
        const seen = new Set<number>()
        for (const f of feedback) {
          if (seen.size >= 15) break
          seen.add(f.rec_id)
        }
        recentlyUsedIds = Array.from(seen)
      }

      const [{ data: profile }, { data: userProfile }, { data: journalProfile }] =
        profileRes ?? [{ data: null }, { data: null }, { data: null }] as never

      if (profile) {
        userPrefs = profile
        zone = (profile.timezone as string | null) ?? null
      }
      if (userProfile) stage = (userProfile.motherhood_stage as string | null) ?? null
      if (userProfile?.support_people?.length) {
        supportPeople = userProfile.support_people.filter(
          (p: { name: string; relationship: string }) => p.name?.trim()
        )
      }
      if (journalProfile) journalContext = journalProfile
    }

    // ── The support branch starts here, and is awaited at the end ───────────
    // It needs nothing from scoring: her history, the library and the safety
    // read are independent of which recommendations she gets. It used to wait
    // for all of it anyway, which is about three round trips of standing still.
    //
    // Deliberately not recorded here and deliberately swallowing its own
    // errors — a support card that cannot be decided is a missing card, never
    // a broken check-in.
    const supportPromise: Promise<Awaited<ReturnType<typeof decideSupport>>> = userId
      ? decideSupport({
          userId,
          mood,
          selectedIndicators,
          checkinId,
          stage,
          zone,
          // The test flag skips the once-a-day and cooldown rules, never
          // safety. Verified against the signed-in caller, not the body.
          supportTest: supportTest
            && !!requester
            && ADMIN_EMAILS.includes(requester.email ?? ''),
        }).catch(err => {
          console.error('[care-kit] support decision failed:', err instanceof Error ? err.message : err)
          return null
        })
      : Promise.resolve(null)

    // ── Step 3: Score and pick — 2 on hard days, 3 otherwise ─────────────────
    // On "Something else" requests, filter out currently-shown recs so she
    // always gets fresh suggestions. If the pool shrinks too far, fall back to
    // the full candidate set (the scoring novelty penalty still applies).
    const count = HARD_DAY_MOODS.has(mood.toLowerCase()) ? 2 : 3
    const excludedSet     = new Set(excludedIds)
    const freshCandidates = candidates.filter(c => !excludedSet.has(c.rec_id))
    const scoringPool     = freshCandidates.length >= count ? freshCandidates : candidates

    const mergedRecentIds = [
      ...excludedIds,
      ...recentlyUsedIds.filter(id => !excludedSet.has(id)),
    ]

    const recommendations = pickTopN(
      mood,
      timeAvailable as any,
      scoringPool,
      count,
      feedbackWeights,
      mergedRecentIds,
      userPrefs,
      { whatHelps: journalContext.what_helps, recurringTriggers: journalContext.recurring_triggers },
      // What she actually tapped. Already computed for the support card and,
      // until now, never used to decide what goes in the kit.
      signalsFromLabels(selectedIndicators)
    )

    // ── Step 4: The line at the top, who to reach out to, hard-day moments ───
    const header = await chooseHeader(mood, emotionalIndicators)
    const people = peopleLines(recommendations, supportPeople, userPrefs.total_checkins ?? 0)
    const showedUp = HARD_DAY_MOODS.has(mood.toLowerCase()) ? await chooseShowedUp() : null

    // ── Steps 5 and 6: Record the check-in, and what she tapped ────────────
    // Two independent writes, so they go together rather than one after the
    // other. "Something else" sends checkinId back and reuses it, so a swap
    // never counts as her showing up again. See lib/checkins.ts.
    let checkin: { id: string | null; isNew: boolean } = { id: null, isNew: false }

    const indicatorWrite = (userId && supabaseAdmin && selectedIndicators.length > 0)
      ? supabaseAdmin
          .from('user_preference_profile')
          .upsert(
            { user_id: userId, recent_indicators: selectedIndicators, updated_at: new Date().toISOString() },
            { onConflict: 'user_id', ignoreDuplicates: false }
          )
          // Non-fatal — the column may not exist until the migration is run,
          // and it is not worth a broken check-in either way.
          .then(() => undefined, () => undefined)
      : Promise.resolve(undefined)

    const [recorded] = await Promise.all([
      (userId && recommendations.length > 0)
        ? recordCheckin(userId, { mood, timeAvailable, source: 'care_kit' }, checkinId)
        : Promise.resolve(checkin),
      indicatorWrite,
    ])
    checkin = recorded

    // ── Step 7: The support card, now that everything else is settled ──────
    // Started before scoring; collected here. A row in support_suggestions
    // means the card reached her screen, which only the client can say, so
    // nothing is recorded by this route.
    let support = await supportPromise

    // Two asks to write, on one screen, is one ask too many — but the answer
    // is one ask, not none.
    //
    // The first attempt at this dropped the support card whenever the kit held
    // a Reflection card. That removed the double prompt by removing the
    // hand-off: the same signal that produces a journal card also steers the
    // kit toward Reflection, so the card stopped appearing on every path that
    // could produce it and the journal prompt was unreachable.
    //
    // Now the card stays and carries the question the kit already asked, so the
    // page she lands on asks the same thing rather than a second thing.
    if (support && isJournalLink(support.link)) {
      const alreadyAsked = recommendations.find(worthCarryingToJournal)
      if (alreadyAsked) support = withKitQuestion(support, alreadyAsked.title)
    }

    return NextResponse.json({
      recommendations,
      header,
      people,
      showedUp,
      support,
      checkinId: checkin.id,
      isNewCheckin: checkin.isNew,
      policyVersion: POLICY_VERSION,
    })
  } catch (err) {
    console.error('[care-kit] Error:', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

/**
 * The line at the top of her kit.
 *
 * If she tapped something on the heart screen, respond to that, taking the
 * first heart option she tapped that has an active row. Otherwise rotate
 * through the lines for her mood.
 *
 * Responds to what she's feeling rather than repeating what she selected.
 * Returns '' if the table is unreachable or has nothing active for her mood:
 * the page then shows "Your care kit" with no line under it, which reads fine,
 * and the error is logged so a missing line never goes unnoticed.
 */
async function chooseHeader(mood: string, heartTaps: string[]): Promise<string> {
  try {
    const lines = (await getCareKitLines())
      .filter(l => l.active && l.mood.toLowerCase() === mood.toLowerCase())

    for (const tap of heartTaps) {
      const hit = lines.find(l => l.type === 'heart' && l.option === tap)
      if (hit) return hit.text
    }

    const moodLines = lines.filter(l => l.type === 'mood')
    if (moodLines.length > 0) return moodLines[Math.floor(Math.random() * moodLines.length)].text

    console.error(`[care-kit] no active header lines for mood "${mood}"`)
  } catch (err) {
    console.error('[care-kit] header lines unavailable:', err instanceof Error ? err.message : err)
  }
  return ''
}

/**
 * On a hard day, the words for two moments: when she taps Done, and when she
 * heads home. One line of each, rotating.
 *
 * Hard days only. Checking in while overwhelmed is itself her choosing herself,
 * and saying so on a good day would ring hollow. No counts, no streaks: the
 * product removed points on purpose, and this must not turn into them.
 *
 * Returns null if neither is available, and the page simply skips the moments.
 */
async function chooseShowedUp(): Promise<{ done: string; leaving: string } | null> {
  try {
    const lines = (await getCareKitLines()).filter(l => l.active)
    const pick = (type: 'done' | 'leaving') => {
      const pool = lines.filter(l => l.type === type)
      return pool.length ? pool[Math.floor(Math.random() * pool.length)].text : ''
    }
    const done = pick('done')
    const leaving = pick('leaving')
    return done || leaving ? { done, leaving } : null
  } catch (err) {
    console.error('[care-kit] hard-day lines unavailable:', err instanceof Error ? err.message : err)
    return null
  }
}

/**
 * "Maya or Tasha might be good for this." on every card that involves reaching
 * out to someone.
 *
 * Two names, rotating with each check-in, so it doesn't settle on one person.
 * Relationship can't be used to choose: nobody has filled in "best for", and
 * choosing by label alone picked the husband 4 times out of 5, which could land
 * badly for a mother whose partner is part of what's heavy.
 */
function peopleLines(
  recs: Recommendation[],
  circle: { name: string }[],
  rotation: number,
): Record<number, string> {
  const names = circle.map(p => p.name.trim()).filter(Boolean)
  if (names.length === 0) return {}

  const line = names.length === 1
    ? `${names[0]} might be good for this.`
    : `${names[rotation % names.length]} or ${names[(rotation + 1) % names.length]} might be good for this.`

  return Object.fromEntries(
    recs.filter(r => r.category === 'Connection').map(r => [r.rec_id, line])
  )
}

