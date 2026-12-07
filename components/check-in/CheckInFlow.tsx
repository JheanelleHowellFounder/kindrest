'use client'

import { useState, useEffect, useRef, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import { X, ChevronRight, ChevronLeft, Bookmark, CheckCircle2, ChevronDown } from 'lucide-react'
import { MOODS, MENTAL_INDICATORS, PHYSICAL_INDICATORS, EMOTIONAL_INDICATORS } from '@/lib/mock-data'
import { worthCarryingToJournal } from '@/lib/journal-prompts'
import type { MoodLabel, TimeAvailable, Recommendation, RegulationType } from '@/lib/types'
import { useAuth } from '@/lib/auth-context'
import { supabase } from '@/lib/supabase'
import { authedFetch } from '@/lib/api-client'
import { assessSafety, type SafetyLevel } from '@/lib/safety'
import { CrisisCard } from '@/components/shared/CrisisCard'
import { GentleCard } from '@/components/shared/GentleCard'
import { trackEvent } from '@/lib/analytics'
import { track as trackGrowth } from '@/lib/posthog'

type Step = 'mood' | 'mental' | 'physical' | 'emotional' | 'time' | 'carekit' | 'journal'
type FeedbackRating = 1 | 2 | 3  // 1=skip  2=save  3=did_it

/** One support, decided server-side by lib/support-decision.ts. */
interface SupportCard {
  id: string
  name: string
  whyItHelps: string | null
  link: string | null
  signal: string
}

const TIME_OPTIONS = [
  { value: '2_minutes',       label: '2 min',  sub: 'Just a quick breath',  emoji: '⏳' },
  { value: '5_minutes',       label: '5 min',  sub: 'A short reset',        emoji: '🌸' },
  { value: '10_minutes',      label: '10 min', sub: 'Meaningful pause',     emoji: '🌿' },
  { value: '15_plus_minutes', label: '15+ min',sub: 'Deep restoration',     emoji: '🌎' },
]

const STEPS: Step[] = ['mood','mental','physical','emotional','time','carekit']

const JOURNAL_AFFIRMATIONS = [
  "Getting it out of your head is one of the most powerful things you can do for yourself.",
  "You don't have to have it figured out. Writing it down is enough.",
  "The act of naming what you're feeling is already a form of healing.",
  "You showed up for yourself today. That's not a small thing.",
  "There's no right way to feel. You're doing this exactly right.",
  "Sometimes the most productive thing you can do is just let it out.",
  "Your feelings deserve space. Thank you for giving them some.",
  "Writing is how we make sense of the things that don't quite make sense yet.",
  "You are not too much. You are a mother doing her best, and that is everything.",
  "This moment of honesty with yourself matters more than you know.",
]

// Map indicator labels back to their regulation_type for the API
const INDICATOR_TYPE_MAP: Record<string, RegulationType> = {}
;[...MENTAL_INDICATORS, ...PHYSICAL_INDICATORS, ...EMOTIONAL_INDICATORS].forEach(i => {
  if (i.label && i.regulation_type) {
    INDICATOR_TYPE_MAP[i.label] = i.regulation_type as RegulationType
  }
})

// Map the user's selected mood (ui_label lowercase) to Airtable mood_label
/**
 * Which indicator set belongs to each mood she picks.
 *
 * Derived from MOODS rather than hardcoded. The two vocabularies genuinely
 * differ — she picks "Overwhelmed", the indicators for it are tagged
 * "Struggling" — and a hand-written map drifted out of sync: "Overwhelmed"
 * matched nothing, so every indicator screen rendered empty, and "Struggling"
 * silently pulled the more severe list.
 */
const MOOD_TO_LABEL: Record<string, string> = Object.fromEntries(
  MOODS.map(m => [m.ui_label.toLowerCase(), m.mood_label])
)

export function CheckInFlow() {
  const router = useRouter()

  /**
   * Test mode: /check-in?supportTest=1
   *
   * Skips once-a-day, the 14-day repeat and dismissed, so every scenario can
   * be tried in one sitting instead of one a day. Never skips safety or the
   * hard-day rule, and the server verifies the caller is an admin before
   * honouring it — the flag alone proves nothing.
   *
   * Read from the URL rather than always-on for admins, so testing is a choice
   * and the real behaviour is still what an admin sees by default.
   *
   * Held in sessionStorage once seen, because a run of twenty check-ins goes
   * back through the app between each one and the parameter does not survive
   * in-app navigation. Without this the flag silently lapsed partway through a
   * test run, the once-a-day rule took over, and every remaining row looked
   * like a bug. `?supportTest=0` clears it; so does closing the tab.
   */
  const supportTest = useMemo(() => {
    if (typeof window === 'undefined') return false
    const param = new URLSearchParams(window.location.search).get('supportTest')
    if (param === '1') {
      try { sessionStorage.setItem('kr_support_test', '1') } catch {}
      return true
    }
    if (param === '0') {
      try { sessionStorage.removeItem('kr_support_test') } catch {}
      return false
    }
    try { return sessionStorage.getItem('kr_support_test') === '1' } catch { return false }
  }, [])
  const { user, loading: authLoading } = useAuth()
  const userId = user?.id

  // Redirect unauthenticated visitors to sign in, then bring them right back
  // here — the check-in flow calls real, costed AI endpoints and writes real
  // data, so it must never run for someone who isn't actually signed in.
  useEffect(() => {
    if (!authLoading && !user) router.push('/signin?redirect=/check-in')
  }, [authLoading, user, router])

  const [step, setStep]             = useState<Step>('mood')
  const [mood, setMood]             = useState<MoodLabel | null>(null)
  const [mentalIndicators, setMentalIndicators]     = useState<string[]>([])
  const [physicalIndicators, setPhysicalIndicators] = useState<string[]>([])
  const [emotionalIndicators, setEmotionalIndicators] = useState<string[]>([])
  const [timeAvailable, setTimeAvailable] = useState<TimeAvailable | null>(null)

  // Journal state (unknown door)
  const [journalEntry, setJournalEntry]   = useState('')
  const [journalSaving, setJournalSaving] = useState(false)
  const [journalDone, setJournalDone]     = useState(false)
  const [journalAffirmation, setJournalAffirmation] = useState('')
  const [journalSafety, setJournalSafety] = useState<SafetyLevel>('none')

  // Care kit state
  const [careKit, setCareKit]             = useState<Recommendation[]>([])
  // The line at the top of the kit, from the founder's "Care Kit Lines" table.
  // Set once per check-in, so "Something else" swaps the cards, not the words above them.
  const [careKitHeader, setCareKitHeader] = useState<string>('')
  // rec_id → "Maya or Tasha might be good for this." on cards about reaching out.
  const [people, setPeople]               = useState<Record<number, string>>({})
  // Hard days only: the words for when she taps Done, and for when she heads home.
  const [showedUp, setShowedUp]           = useState<{ done: string; leaving: string } | null>(null)
  // The one card whose Done gets the acknowledgment, so it appears once, not on every card.
  const [doneMomentRecId, setDoneMomentRecId] = useState<number | null>(null)
  // The kit holds one card back. Choosing is work, and the less capacity she
  // has the fewer options should be in front of her — so the count slides with
  // her mood, inherited from the fetch rather than decided again here.
  //
  //   Overwhelmed / Struggling   fetches 2, shows 1
  //   Okay / Good / Thriving     fetches 3, shows 2
  //
  // Always all-but-one, so there is no mood logic in this component and no
  // second place for the rule to drift out of step with the API.
  //
  // Collapses on every new result, so "Something else" never reopens where she
  // left off. Anything unrevealed is never rendered, so it cannot record a
  // rating: the only feedback we keep is about things she actually saw.
  const [showAllRecs, setShowAllRecs] = useState(false)

  // One piece of outside support, decided server-side. Usually null.
  const [support, setSupport] = useState<SupportCard | null>(null)
  /** Which ordering answered. Shown in the flag strip so a test run can never
   *  again be spent wondering whether the build is the new one. */
  const [policyVersion, setPolicyVersion] = useState<string | null>(null)
  const [supportDismissed, setSupportDismissed] = useState(false)
  // 'shown' is recorded when the card reaches the screen, not when it is
  // decided — so a row in support_suggestions means she saw it. This keeps it
  // to once per card, across re-renders and a swap.
  const shownRecorded = useRef<string | null>(null)
  const [leavingLine, setLeavingLine]     = useState<string | null>(null)
  // The check-in this care kit belongs to. Sent back on "Something else" so a
  // swap stays the same check-in instead of counting her as showing up again.
  const [checkinId, setCheckinId]         = useState<string | null>(null)
  const [isLoading, setIsLoading]         = useState(false)
  const [feedbackSent, setFeedbackSent]   = useState<Record<number, FeedbackRating>>({})
  const [expandedRecs, setExpandedRecs]   = useState<Set<number>>(new Set())
  const [mailingSubscribed, setMailingSubscribed] = useState(false)
  const [retryCount, setRetryCount]       = useState(0)
  const [shownIds, setShownIds]           = useState<number[]>([])

  // Reflective rec — inline journal response
  const [reflectingRecId, setReflectingRecId] = useState<number | null>(null)
  const [reflectionText, setReflectionText]   = useState('')
  const [reflectionSaving, setReflectionSaving] = useState(false)
  const [reflectionDone, setReflectionDone]   = useState<Set<number>>(new Set())
  const [reflectionAffirmations, setReflectionAffirmations] = useState<Record<number, string>>({})
  const [reflectionCrisis, setReflectionCrisis] = useState<Set<number>>(new Set())
  const [reflectionDistress, setReflectionDistress] = useState<Set<number>>(new Set())

  // Pre-load the user's preferred time window from their profile so the time
  // step shows their usual choice already selected (they can always change it)
  useEffect(() => {
    if (!user || !supabase) return
    supabase
      .from('user_profiles')
      .select('preferred_time_window')
      .eq('user_id', user.id)
      .single()
      .then(({ data }) => {
        if (data?.preferred_time_window && !timeAvailable) {
          setTimeAvailable(data.preferred_time_window as TimeAvailable)
        }
      })
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user])

  const stepIndex = STEPS.indexOf(step)
  const progress  = (stepIndex / (STEPS.length - 1)) * 100

  // Derive regulation types from all selected indicators
  function getRegulationTypes(): RegulationType[] {
    const allSelected = [...mentalIndicators, ...physicalIndicators, ...emotionalIndicators]
    const types = new Set<RegulationType>()
    allSelected.forEach(label => {
      const type = INDICATOR_TYPE_MAP[label]
      if (type) types.add(type)
    })
    return Array.from(types)
  }

  async function fetchCareKit(excludedIds: number[] = [], broaden = false, reuseCheckinId: string | null = null) {
    if (!mood || !timeAvailable) return
    setIsLoading(true)
    try {
      const res = await authedFetch('/api/care-kit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mood,
          timeAvailable,
          selectedIndicators: [...mentalIndicators, ...physicalIndicators, ...emotionalIndicators],
          // Heart-screen taps on their own, in tap order — the header responds to these.
          emotionalIndicators,
          // null on a new check-in; the current one on "Something else"
          checkinId: reuseCheckinId,
          supportTest,
          // On retry, skip the regulation-type pre-filter so the pool widens
          // to all recs for the current phase — avoids the same 3 coming back.
          regulationTypes: broaden ? [] : getRegulationTypes(),
          userId,
          excludedIds,
        }),
      })
      const data = await res.json()
      if (data.recommendations) {
        setCareKit(data.recommendations)
        setShowAllRecs(false)
        // Deliberately only on a fresh check-in. The server returns null for a
        // swap, and overwriting here would make the card vanish mid-decision.
        if (!reuseCheckinId) {
          setSupport((data.support as SupportCard | null) ?? null)
          setPolicyVersion((data.policyVersion as string | null) ?? null)
          setSupportDismissed(false)
        }
        // She completed a check-in and got her kit. No mood, no indicators — just that.
        // Once per check-in: "Something else" used to fire this again every time.
        if (data.isNewCheckin !== false) trackEvent('checkin_completed')

        // Activation. Only the first one — the flag is local, so at worst a new
        // device reports it twice; PostHog dedupes on the person either way.
        try {
          if (!localStorage.getItem('kindrest_first_checkin')) {
            localStorage.setItem('kindrest_first_checkin', '1')
            trackGrowth('first_checkin_completed')
          }
        } catch { /* storage unavailable — not worth failing for */ }
        // Accumulate all IDs ever shown so future retries avoid them too
        setShownIds(prev => {
          const next = [...prev]
          for (const r of data.recommendations) {
            if (!next.includes(r.rec_id)) next.push(r.rec_id)
          }
          return next
        })
      }
      if (data.header) setCareKitHeader(prev => prev || data.header)
      setPeople(data.people ?? {})
      if (data.checkinId) setCheckinId(data.checkinId)
      // Kept from the first load, like the header, so "Something else" doesn't reshuffle it.
      if (data.showedUp) setShowedUp(prev => prev ?? data.showedUp)

      // First check-in complete: add to MailerLite Active Users (fire-and-forget)
      if (!mailingSubscribed && userId && userId !== 'demo-user-001') {
        setMailingSubscribed(true)
        fetch('/api/mailerlite/subscribe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ userId, group: 'active_users' }),
        }).catch(() => {/* non-critical, silent fail */})
      }
    } catch (err) {
      console.error('[CheckInFlow] Failed to fetch care kit:', err)
    } finally {
      setIsLoading(false)
    }
  }

  async function sendFeedback(rec: Recommendation, rating: FeedbackRating) {
    // Optimistic UI update
    setFeedbackSent(prev => ({ ...prev, [rec.rec_id]: rating }))

    try {
      await authedFetch('/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId,
          rec_id: rec.rec_id,
          rec_title: rec.title,
          rating,
          checkInMood: mood,
          regulationPhase: rec.regulation_phase,
          regulationType: rec.regulation_type,
          category: rec.category,
          effortLevel: rec.effort_level,
        }),
      })
    } catch (err) {
      console.error('[CheckInFlow] Failed to send feedback:', err)
    }
  }

  async function saveJournalEntry() {
    if (!journalEntry.trim() || !user) return
    setJournalSaving(true)
    try {
      await authedFetch('/api/journal-entry', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: journalEntry.trim(), userId: user.id, source: 'unknown_door' }),
      })
      setJournalSafety(assessSafety(journalEntry))
      const affirmation = JOURNAL_AFFIRMATIONS[Math.floor(Math.random() * JOURNAL_AFFIRMATIONS.length)]
      setJournalAffirmation(affirmation)
      setJournalDone(true)
    } catch (err) {
      console.error('[CheckInFlow] Journal save failed:', err)
    } finally {
      setJournalSaving(false)
    }
  }

  async function saveReflection(rec: Recommendation) {
    if (!reflectionText.trim() || !user) return
    setReflectionSaving(true)
    try {
      await authedFetch('/api/journal-entry', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          content: reflectionText.trim(),
          userId: user.id,
          source: 'reflective_rec',
        }),
      })
      const level = assessSafety(reflectionText)
      if (level === 'danger') setReflectionCrisis(prev => new Set(prev).add(rec.rec_id))
      if (level === 'distress') setReflectionDistress(prev => new Set(prev).add(rec.rec_id))
      const affirmation = JOURNAL_AFFIRMATIONS[Math.floor(Math.random() * JOURNAL_AFFIRMATIONS.length)]
      setReflectionAffirmations(prev => ({ ...prev, [rec.rec_id]: affirmation }))
      setReflectionDone(prev => new Set(prev).add(rec.rec_id))
      setReflectingRecId(null)
      setReflectionText('')
      // Reflecting counts as engagement — log it as "did it"
      sendFeedback(rec, 3)
    } catch (err) {
      console.error('[CheckInFlow] Reflection save failed:', err)
    } finally {
      setReflectionSaving(false)
    }
  }

  function goNext() {
    const next = STEPS[stepIndex + 1]
    if (!next) return
    if (next === 'carekit') {
      setRetryCount(0)
      setShownIds([])
      // A fresh pass through the check-in: a new check-in, never a reused one.
      setCheckinId(null)
      fetchCareKit([], false, null)
    }
    setStep(next)
  }

  function goBack() {
    const prev = STEPS[stepIndex - 1]
    if (prev) setStep(prev)
    else router.push('/')
  }

  /**
   * Record what happened to the card.
   *
   * Never allowed to break a check-in: the route always answers 200, and
   * anything that still goes wrong is swallowed here.
   *
   * The analytics event carries the support id and nothing else. Not the
   * signal, not her mood, not what she tapped. The id says which card;
   * anything more would say something about her.
   */
  function recordSupport(action: 'shown' | 'opened' | 'dismissed', card: SupportCard) {
    trackEvent(
      `support_${action}` as 'support_shown' | 'support_opened' | 'support_dismissed',
      { support_id: card.id }
    )
    authedFetch('/api/support-event', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ supportId: card.id, signal: card.signal, action }),
    }).catch(() => {})
  }

  /**
   * "Take a look".
   *
   * Our own pages stay in the tab — sending her to /village in a new window
   * would leave a dead check-in behind her. Everything else opens away from
   * Kindrest, so her check-in is still here when she comes back.
   */
  function openSupport(card: SupportCard) {
    if (!card.link) return
    recordSupport('opened', card)
    const internal = /^(\/|https?:\/\/(www\.)?kindrest\.co(\/|$))/.test(card.link)
    if (internal) router.push(card.link.replace(/^https?:\/\/(www\.)?kindrest\.co/, '') || '/')
    else window.open(card.link, '_blank', 'noopener,noreferrer')
  }

  /**
   * "Not for me". No confirmation, no follow-up question.
   *
   * In test mode the card goes away but nothing is written. A dismissal is
   * permanent by design, so a tester working through a table would otherwise
   * retire real library rows from her own account one tap at a time — and
   * never see them again outside test mode.
   */
  function dismissSupport(card: SupportCard) {
    setSupportDismissed(true)
    if (!supportTest) recordSupport('dismissed', card)
  }

  function toggleIndicator(list: string[], setList: (v: string[]) => void, value: string) {
    setList(list.includes(value) ? list.filter(v => v !== value) : [...list, value])
  }

  // 'shown' means shown. Fires when the card is on screen, not when the
  // server decided it, and once per card even across a swap or a re-render.
  useEffect(() => {
    if (!support || supportDismissed) return
    if (shownRecorded.current === support.id) return
    shownRecorded.current = support.id
    recordSupport('shown', support)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [support, supportDismissed])

  // Filter indicators to only show options relevant to the selected mood
  const moodLabel = mood ? (MOOD_TO_LABEL[mood] ?? 'Okay') : 'Okay'

  // If a mood ever has no indicators tagged to it, fall back to the Okay set
  // rather than showing her an empty screen with a Continue button.
  const forMood = <T extends { mood_label: string }>(list: T[]): T[] => {
    const hit = list.filter(i => i.mood_label === moodLabel)
    return hit.length > 0 ? hit : list.filter(i => i.mood_label === 'Okay')
  }
  // Overwhelmed and Struggling: two cards, and the "showed up" moments.
  const isHardDay = mood === 'overwhelmed' || mood === 'struggling'

  /** All but one, never fewer than one — the pool can thin to a single rec on
   *  repeated "Something else" taps. */
  const visibleRecCount = showAllRecs ? careKit.length : Math.max(1, careKit.length - 1)
  const hasMoreToShow = careKit.length > visibleRecCount

  const filteredMental    = forMood(MENTAL_INDICATORS)
  const filteredPhysical  = forMood(PHYSICAL_INDICATORS)
  const filteredEmotional = forMood(EMOTIONAL_INDICATORS)

  if (authLoading || !user) {
    return (
      <div className="min-h-screen bg-cream flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-mustard border-t-transparent rounded-full animate-spin" />
      </div>
    )
  }

  return (
    <div className="flex flex-col min-h-screen">
      {/* The badge used to live inside the support card, which made it useless
          for the one question it has to answer: is the flag still on when no
          card appeared? Here it is visible on every screen of the flow. */}
      {supportTest && (
        <div className="bg-mustard/10 border-b border-mustard/25 px-5 py-1.5 flex items-center justify-center gap-2">
          <span className="font-display font-semibold text-[9.5px] uppercase tracking-[0.12em] text-mustard">
            test mode
          </span>
          <span className="font-sans text-[10.5px] text-chocolate/45">
            once-a-day and cooldowns off
          </span>
          {policyVersion && (
            <span className="font-mono text-[9.5px] text-chocolate/35">
              {policyVersion}
            </span>
          )}
        </div>
      )}

      {/* Progress bar */}
      {step !== 'carekit' && step !== 'journal' && (
        <div className="px-5 pt-12 pb-4">
          <div className="flex items-center gap-3">
            {step !== 'mood' && (
              <button onClick={goBack} className="text-chocolate/50">
                <ChevronLeft size={20} />
              </button>
            )}
            <div className="flex-1 h-1.5 bg-beige/40 rounded-full overflow-hidden">
              <div
                className="h-full bg-mustard rounded-full transition-all duration-500"
                style={{ width: `${progress}%` }}
              />
            </div>
            <button onClick={() => router.push('/')} className="text-chocolate/40">
              <X size={20} />
            </button>
          </div>
        </div>
      )}

      <div className="flex-1 px-5 pb-8">

        {/* ── MOOD ─────────────────────────────────────────────────────────── */}
        {step === 'mood' && (
          <div className="space-y-6">
            <div>
              <h1 className="font-serif text-3xl text-chocolate leading-tight">
                How are you feeling right now?
              </h1>
              <p className="font-sans text-sm text-chocolate/50 mt-2">
                There&apos;s no wrong answer, just check in with yourself
              </p>
            </div>
            <div className="space-y-3">
              {MOODS.map((m) => {
                const moodValue = m.ui_label.toLowerCase() as MoodLabel
                const isSelected = mood === moodValue
                return (
                  <button
                    key={m.id}
                    onClick={() => setMood(moodValue)}
                    className={`w-full flex items-center gap-4 p-4 rounded-2xl border-2 transition-all text-left ${
                      isSelected ? 'border-mustard bg-mustard/5' : 'border-beige/30 bg-white hover:border-beige'
                    }`}
                  >
                    <span className="text-2xl">{m.emoji}</span>
                    <div>
                      <p className="font-display font-semibold text-chocolate">{m.ui_label}</p>
                      <p className="text-xs text-chocolate/50 font-sans">{m.ui_description}</p>
                    </div>
                  </button>
                )
              })}
              <button
                onClick={() => setStep('journal')}
                className="w-full flex items-center gap-4 p-4 rounded-2xl border-2 border-dashed border-beige/50 bg-transparent hover:border-beige transition-all text-left"
              >
                <span className="text-2xl">✍️</span>
                <div>
                  <p className="font-display font-semibold text-chocolate">I&apos;m not sure</p>
                  <p className="text-xs text-chocolate/50 font-sans">Let&apos;s write it out instead</p>
                </div>
              </button>
            </div>
            {mood && (
              <button onClick={goNext} className="btn-primary">
                Continue <ChevronRight size={16} className="inline ml-1" />
              </button>
            )}
          </div>
        )}

        {/* ── JOURNAL (unknown door) ────────────────────────────────────────── */}
        {step === 'journal' && (
          <div className="space-y-6 pt-2">
            {!journalDone ? (
              <>
                <div>
                  <h1 className="font-serif text-3xl text-chocolate leading-tight">
                    How are you really?
                  </h1>
                  <p className="font-sans text-sm text-chocolate/50 mt-2">
                    No structure needed. Just write what&apos;s true right now.
                  </p>
                </div>
                <textarea
                  value={journalEntry}
                  onChange={e => setJournalEntry(e.target.value)}
                  placeholder="Start anywhere..."
                  rows={8}
                  className="w-full bg-white border border-beige/30 rounded-2xl px-4 py-3 text-base font-sans text-chocolate placeholder:text-chocolate/25 outline-none focus:border-mustard/40 resize-none leading-relaxed"
                  autoFocus
                />
                <button
                  onClick={saveJournalEntry}
                  disabled={!journalEntry.trim() || journalSaving}
                  className="btn-primary disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  {journalSaving ? 'Saving...' : 'I\'m done writing'}
                </button>
                <button
                  onClick={() => setStep('mood')}
                  className="w-full text-center text-sm text-chocolate/40 font-sans py-2 hover:text-chocolate/60 transition-colors"
                >
                  Back to check-in
                </button>
              </>
            ) : journalSafety === 'danger' ? (
              <div className="space-y-5 pt-2">
                <CrisisCard />
                <button onClick={() => router.push('/')} className="btn-primary">
                  Back to Home
                </button>
              </div>
            ) : journalSafety === 'distress' ? (
              <div className="space-y-5 pt-2">
                <p className="font-serif text-xl text-chocolate leading-snug text-center px-4">
                  {journalAffirmation}
                </p>
                <GentleCard />
                <button onClick={() => router.push('/')} className="btn-primary">
                  Back to Home
                </button>
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center min-h-[60vh] text-center space-y-6">
                <div className="text-5xl">🤎</div>
                <p className="font-serif text-2xl text-chocolate leading-snug px-4">
                  {journalAffirmation}
                </p>
                <button onClick={() => router.push('/')} className="btn-primary">
                  Back to Home
                </button>
              </div>
            )}
          </div>
        )}

        {/* ── MENTAL ───────────────────────────────────────────────────────── */}
        {step === 'mental' && (
          <IndicatorStep
            title="How's your mind?"
            subtitle="No judgment, just noticing"
            indicators={filteredMental.map(i => ({ label: i.label, emoji: i.emoji }))}
            selected={mentalIndicators}
            onToggle={(v) => toggleIndicator(mentalIndicators, setMentalIndicators, v)}
            onContinue={goNext}
            activeColor="bg-violet-500 text-white border-violet-500"
          />
        )}

        {/* ── PHYSICAL ─────────────────────────────────────────────────────── */}
        {step === 'physical' && (
          <IndicatorStep
            title="How's your body feeling?"
            subtitle="Your body holds so much"
            indicators={filteredPhysical.map(i => ({ label: i.label, emoji: i.emoji }))}
            selected={physicalIndicators}
            onToggle={(v) => toggleIndicator(physicalIndicators, setPhysicalIndicators, v)}
            onContinue={goNext}
            activeColor="bg-emerald-500 text-white border-emerald-500"
          />
        )}

        {/* ── EMOTIONAL ────────────────────────────────────────────────────── */}
        {step === 'emotional' && (
          <IndicatorStep
            title="What's in your heart?"
            subtitle="All feelings are welcome here"
            indicators={filteredEmotional.map(i => ({ label: i.label, emoji: i.emoji }))}
            selected={emotionalIndicators}
            onToggle={(v) => toggleIndicator(emotionalIndicators, setEmotionalIndicators, v)}
            onContinue={goNext}
            activeColor="bg-rose-500 text-white border-rose-500"
          />
        )}

        {/* ── TIME ─────────────────────────────────────────────────────────── */}
        {step === 'time' && (
          <div className="space-y-6">
            <div>
              <h1 className="font-serif text-3xl text-chocolate leading-tight">
                How much time do you have?
              </h1>
              <p className="font-sans text-sm text-chocolate/50 mt-2">
                Even 2 minutes can make a difference
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              {TIME_OPTIONS.map((opt) => {
                const isSelected = timeAvailable === opt.value
                return (
                  <button
                    key={opt.value}
                    onClick={() => setTimeAvailable(opt.value as TimeAvailable)}
                    className={`p-4 rounded-2xl border-2 text-center transition-all ${
                      isSelected ? 'border-mustard bg-mustard/5' : 'border-beige/30 bg-white hover:border-beige'
                    }`}
                  >
                    <div className="text-2xl mb-1">{opt.emoji}</div>
                    <p className="font-display font-bold text-chocolate">{opt.label}</p>
                    <p className="text-xs text-chocolate/50 font-sans">{opt.sub}</p>
                  </button>
                )
              })}
            </div>
            <div className="bg-rose-50 rounded-xl p-3 flex items-center gap-2">
              <span className="text-rose-400">❤</span>
              <p className="text-xs text-rose-600 font-sans">
                Remember: caring for yourself isn&apos;t selfish, it&apos;s essential
              </p>
            </div>
            {timeAvailable && (
              <button onClick={goNext} className="btn-primary">
                Create My Care Kit
              </button>
            )}
          </div>
        )}

        {/* ── CARE KIT ─────────────────────────────────────────────────────── */}
        {step === 'carekit' && (
          <div className="space-y-5 pt-4">
            {/*
              Kept deliberately short. This page used to carry ~190 words and 9
              buttons: a 65-word AI paragraph, mood and time pills, database labels
              on every card, and "Did this help?" before she'd done anything. The
              substance — titles and the lead description — is untouched.
            */}

            {/* Heading home from a hard day. A moment, not a toast: tap anywhere to go now. */}
            {leavingLine && (
              <button
                onClick={() => router.push('/')}
                className="fixed inset-0 z-50 flex items-center justify-center px-8 bg-chocolate/45 backdrop-blur-[2px] w-full"
                aria-label="Back to Home"
              >
                <div className="bg-cream rounded-[26px] px-7 py-9 text-center max-w-[360px] w-full">
                  <p className="text-3xl mb-4" aria-hidden>🤎</p>
                  <p className="font-serif text-[23px] leading-[1.3] text-chocolate">{leavingLine}</p>
                </div>
              </button>
            )}
            <div>
              <p className="text-xs font-display font-semibold text-mustard uppercase tracking-widest mb-2">
                Your Care Kit
              </p>
              {isLoading && !careKitHeader ? (
                <div className="flex items-center gap-2">
                  <div className="w-4 h-4 border-2 border-mustard border-t-transparent rounded-full animate-spin" />
                  <p className="text-sm text-chocolate/50 font-sans">Building your care kit…</p>
                </div>
              ) : careKitHeader ? (
                <h1 className="font-serif text-[24px] text-chocolate leading-snug">
                  {careKitHeader}
                </h1>
              ) : null}
            </div>

            {/* Recommendations with feedback */}
            <div className="space-y-3">
              {isLoading ? (
                // Skeleton cards while loading
                // Matches the count this mood will actually show, so nothing
                // flashes and then collapses.
                (isHardDay ? [0] : [0, 1]).map(i => (
                  <div key={i} className={`rounded-2xl p-4 animate-pulse ${i === 0 ? 'bg-chocolate/10 h-28' : 'bg-beige/20 h-20'}`} />
                ))
              ) : (
                careKit.slice(0, visibleRecCount).map((rec, i) => {
                  const fb = feedbackSent[rec.rec_id]
                  const isPrimary = i === 0
                  const isExpanded = expandedRecs.has(rec.rec_id)

                  return (
                    <div
                      key={rec.id}
                      className={`rounded-2xl p-4 transition-all ${
                        isPrimary ? 'bg-chocolate text-white' : 'bg-white border border-beige/30'
                      } ${fb ? 'opacity-80' : ''}`}
                    >
                      {/* Card header — tappable on secondary to expand */}
                      <div
                        className={`flex items-start justify-between gap-3 ${!isPrimary ? 'cursor-pointer' : ''}`}
                        onClick={() => {
                          if (!isPrimary) {
                            setExpandedRecs(prev => {
                              const next = new Set(prev)
                              next.has(rec.rec_id) ? next.delete(rec.rec_id) : next.add(rec.rec_id)
                              return next
                            })
                          }
                        }}
                      >
                        <div className="flex-1">
                          <h3 className={`font-display font-semibold text-base ${isPrimary ? 'text-white' : 'text-chocolate'}`}>
                            {rec.title}
                          </h3>
                          {isPrimary && (
                            <p className="text-sm mt-1.5 font-sans text-white/70 leading-relaxed">
                              {rec.description}
                            </p>
                          )}
                          {/* Expandable description for secondary cards */}
                          {!isPrimary && isExpanded && (
                            <p className="text-sm mt-2 font-sans text-chocolate/60 leading-relaxed">
                              {rec.description}
                            </p>
                          )}
                          {/* Who from her circle, on the card it's actually about */}
                          {people[rec.rec_id] && (
                            <p className={`text-[12.5px] mt-2 font-sans ${isPrimary ? 'text-mustard' : 'text-chocolate/55'}`}>
                              {people[rec.rec_id]}
                            </p>
                          )}
                        </div>
                        {!isPrimary && (
                          <ChevronDown
                            size={16}
                            className={`text-chocolate/30 flex-shrink-0 mt-0.5 transition-transform duration-200 ${isExpanded ? 'rotate-180' : ''}`}
                          />
                        )}
                      </div>

                      {/* Feedback row — stacked layout so buttons never overflow */}
                      <div className={`mt-3 pt-3 border-t ${isPrimary ? 'border-white/10' : 'border-beige/30'}`}>
                        {reflectionDone.has(rec.rec_id) && reflectionCrisis.has(rec.rec_id) ? (
                          <CrisisCard />
                        ) : reflectionDone.has(rec.rec_id) && reflectionDistress.has(rec.rec_id) ? (
                          <GentleCard />
                        ) : reflectionDone.has(rec.rec_id) ? (
                          <p className={`text-xs font-sans leading-relaxed ${isPrimary ? 'text-white/60' : 'text-chocolate/50'}`}>
                            🤎 {reflectionAffirmations[rec.rec_id] ?? 'You reflected on this. That matters.'}
                          </p>
                        ) : fb ? (
                          fb === 3 && doneMomentRecId === rec.rec_id && showedUp?.done ? (
                            <p className={`font-serif text-[16px] leading-snug ${isPrimary ? 'text-cream' : 'text-chocolate'}`}>
                              🤎 {showedUp.done}
                            </p>
                          ) : (
                            <p className={`text-xs font-sans ${isPrimary ? 'text-white/50' : 'text-chocolate/40'}`}>
                              {fb === 2 ? '✓ Saved for later' : '✓ Done'}
                            </p>
                          )
                        ) : rec.category === 'Reflection' && reflectingRecId === rec.rec_id ? (
                          <div className="space-y-2">
                            <textarea
                              value={reflectionText}
                              onChange={e => setReflectionText(e.target.value)}
                              placeholder="Write here..."
                              rows={5}
                              autoFocus
                              className={`w-full rounded-xl px-3 py-2.5 text-base font-sans resize-none outline-none leading-relaxed ${
                                isPrimary
                                  ? 'bg-white/10 text-white placeholder:text-white/30 border border-white/10 focus:border-white/30'
                                  : 'bg-beige/20 text-chocolate placeholder:text-chocolate/25 border border-beige/30 focus:border-mustard/40'
                              }`}
                            />
                            <div className="flex gap-1.5">
                              <button
                                onClick={() => { setReflectingRecId(null); setReflectionText('') }}
                                className={`flex-1 px-2 py-1.5 rounded-full text-[11px] font-display font-semibold ${
                                  isPrimary ? 'bg-white/10 text-white' : 'bg-beige/30 text-chocolate'
                                }`}
                              >
                                Cancel
                              </button>
                              <button
                                onClick={() => saveReflection(rec)}
                                disabled={!reflectionText.trim() || reflectionSaving}
                                className="flex-1 px-2 py-1.5 rounded-full text-[11px] font-display font-semibold bg-mustard text-white disabled:opacity-40"
                              >
                                {reflectionSaving ? 'Saving...' : 'Done'}
                              </button>
                            </div>
                          </div>
                        ) : worthCarryingToJournal(rec) ? (
                          // Reflecting here records "did it" (see saveReflection).
                          //
                          // Gated on the medium, not on `category === 'Reflection'`,
                          // which offered a typing box for "Record a voice memo on
                          // your phone" — a card that now explicitly says to do it
                          // somewhere else. Same mistake, and the same fix, as the
                          // journal hand-off: category describes the kind of
                          // restoration, not where the doing happens. It also earns
                          // a box for "Get one thing out of your head and onto
                          // paper", which wanted one all along and is filed under
                          // Micro Practice.
                          <div className="flex gap-1.5">
                            <button
                              onClick={() => setReflectingRecId(rec.rec_id)}
                              className="flex-1 flex items-center justify-center gap-1 px-1.5 py-1.5 rounded-full text-[11px] font-display font-semibold transition-all active:scale-95 bg-mustard text-white"
                            >
                              Do this here
                            </button>
                            <FeedbackButton
                              icon={<Bookmark size={12} />}
                              label="Save"
                              onClick={() => sendFeedback(rec, 2)}
                              isPrimary={isPrimary}
                            />
                          </div>
                        ) : (
                          // Two actions, both used. "Not for me" is gone: 14% of real
                          // ratings, and it asked her to reject something on a hard day.
                          // "Something else" below swaps suggestions and records nothing.
                          <div className="flex gap-1.5">
                            <FeedbackButton
                              icon={<CheckCircle2 size={12} />}
                              label="Done"
                              onClick={() => {
                                // First Done on a hard day gets the acknowledgment; later ones don't.
                                if (isHardDay && doneMomentRecId === null) setDoneMomentRecId(rec.rec_id)
                                sendFeedback(rec, 3)
                              }}
                              isPrimary={isPrimary}
                              highlight
                            />
                            <FeedbackButton
                              icon={<Bookmark size={12} />}
                              label="Save"
                              onClick={() => sendFeedback(rec, 2)}
                              isPrimary={isPrimary}
                            />
                          </div>
                        )}
                      </div>
                    </div>
                  )
                })
              )}
            </div>

            {/* Want more? — only when there is genuinely more to show.
                The kit is 2 on a hard day and 3 otherwise, so the label never
                names a number it might get wrong. */}
            {!isLoading && hasMoreToShow && (
              <button
                onClick={() => {
                  setShowAllRecs(true)
                  trackEvent('care_kit_expanded', { shown: careKit.length })
                }}
                className="w-full text-center text-sm font-display font-semibold text-mustard py-2.5"
              >
                Want more?
              </button>
            )}

            {/* ── A little support ──────────────────────────────────────────
                Below the care kit and above the footer, so it is the last
                thing she reads but never the first. Secondary on purpose:
                cream on beige, no chocolate fill, no mustard. The care kit is
                the thing she came for; this is an offer, not an instruction.

                On a hard day it sits here, in the page, which is before the
                leaving moment — that is an overlay shown on her way out. */}
            {support && !supportDismissed && (
              <div className="bg-cream border border-beige rounded-2xl p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-display font-semibold text-[11px] uppercase tracking-[0.14em] text-chocolate/40">
                    A little support, if you want it
                  </p>
                  {/* So a card that only appeared because the rules were off is
                      never mistaken for one a mother would actually see. */}
                  {supportTest && (
                    <span className="font-display font-semibold text-[9.5px] uppercase tracking-[0.1em] text-mustard border border-mustard/40 rounded-full px-2 py-0.5 flex-shrink-0">
                      test mode
                    </span>
                  )}
                </div>
                <div>
                  <p className="font-display font-semibold text-[15px] text-chocolate leading-snug">
                    {support.name}
                  </p>
                  {support.whyItHelps && (
                    <p className="font-sans text-[13px] leading-[1.55] text-chocolate/60 mt-1">
                      {support.whyItHelps}
                    </p>
                  )}
                </div>
                <div className="flex gap-2 pt-0.5">
                  <button
                    onClick={() => openSupport(support)}
                    className="flex-1 border border-chocolate/20 rounded-[12px] py-2 font-display font-semibold text-[13px] text-chocolate"
                  >
                    Take a look
                  </button>
                  <button
                    onClick={() => dismissSupport(support)}
                    className="flex-1 rounded-[12px] py-2 font-sans text-[13px] text-chocolate/45"
                  >
                    Not for me
                  </button>
                </div>
              </div>
            )}

            {/* Footer actions */}
            <div className="space-y-2">
              <button
                onClick={() => {
                  // Hard day: a short moment first, even if she did nothing on this page.
                  // Checking in at all was the choice. Otherwise, straight home.
                  if (isHardDay && showedUp?.leaving && !leavingLine) {
                    setLeavingLine(showedUp.leaving)
                    setTimeout(() => router.push('/'), 3200)
                    return
                  }
                  router.push('/')
                }}
                className="btn-primary"
              >
                Back to Home
              </button>
              {!isLoading && careKit.length > 0 && (
                <button
                  onClick={() => {
                    setFeedbackSent({})
                    setExpandedRecs(new Set())
                    setShowAllRecs(false)
                    const nextCount = retryCount + 1
                    setRetryCount(nextCount)
                    // broaden=true from the first retry onward so the pool
                    // widens beyond the user's selected indicator types
                    fetchCareKit(shownIds, nextCount >= 1, checkinId)
                  }}
                  className="w-full text-center text-sm text-chocolate/40 font-sans py-2 hover:text-chocolate/60 transition-colors"
                >
                  Something else
                </button>
              )}

              {/* The one screen where Kindrest actually suggests what to do. */}
              <p className="font-sans text-[11.5px] text-chocolate/35 leading-relaxed text-center px-2 pt-3">
                Kindrest is a tool, not a therapist. If what you are carrying needs more
                than this, you deserve real care.
              </p>
            </div>
          </div>
        )}

      </div>
    </div>
  )
}

// ── Feedback Button ───────────────────────────────────────────────────────────

function FeedbackButton({
  icon, label, onClick, isPrimary, highlight = false,
}: {
  icon: React.ReactNode
  label: string
  onClick: () => void
  isPrimary: boolean
  highlight?: boolean
}) {
  return (
    <button
      onClick={onClick}
      className={`flex-1 flex items-center justify-center gap-1 px-1.5 py-1.5 rounded-full text-[11px] font-display font-semibold transition-all active:scale-95 ${
        highlight
          ? 'bg-mustard text-white'
          : isPrimary
            ? 'bg-white/10 text-white hover:bg-white/20'
            : 'bg-beige/30 text-chocolate hover:bg-beige/50'
      }`}
    >
      {icon}
      {label}
    </button>
  )
}

// ── Indicator Step ────────────────────────────────────────────────────────────

function IndicatorStep({
  title, subtitle, indicators, selected, onToggle, onContinue, activeColor,
}: {
  title: string
  subtitle: string
  indicators: { label: string; emoji: string }[]
  selected: string[]
  onToggle: (v: string) => void
  onContinue: () => void
  activeColor: string
}) {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-3xl text-chocolate leading-tight">{title}</h1>
        <p className="font-sans text-sm text-chocolate/50 mt-2">{subtitle}</p>
      </div>
      <div className="space-y-2.5">
        {indicators.map(({ label, emoji }) => {
          const isSelected = selected.includes(label)
          return (
            <button
              key={label}
              onClick={() => onToggle(label)}
              className={`w-full flex items-center gap-3 p-3.5 rounded-xl border-2 text-left transition-all ${
                isSelected ? activeColor : 'border-beige/30 bg-white text-chocolate hover:border-beige'
              }`}
            >
              <span className="text-xl">{emoji}</span>
              <span className="font-sans text-sm font-medium">{label}</span>
            </button>
          )
        })}
      </div>
      <p className="text-xs text-center text-chocolate/40 font-sans">
        Tap any that feel true right now
      </p>
      <button onClick={onContinue} className="btn-primary">
        Continue <ChevronRight size={16} className="inline ml-1" />
      </button>
    </div>
  )
}

// ── Moment Step ───────────────────────────────────────────────────────────────

function MomentStep({
  step, total, instruction, onNext, onBack, isFinal = false,
}: {
  step: number
  total: number
  instruction: string
  onNext: () => void
  onBack: () => void
  isFinal?: boolean
}) {
  return (
    <div className="flex flex-col min-h-[70vh] justify-between py-6">
      <div className="bg-amber-50/60 rounded-2xl p-6 flex-1 flex flex-col justify-between">
        <div>
          <h2 className="font-display font-semibold text-chocolate text-xl mb-1">Take a moment</h2>
          <p className="text-sm text-chocolate/50 font-sans mb-4">Give yourself permission to pause.</p>
          <div className="flex gap-1.5 mb-6">
            {[...Array(total)].map((_, i) => (
              <div key={i} className={`h-1 flex-1 rounded-full transition-all ${i < step ? 'bg-mustard' : 'bg-beige/40'}`} />
            ))}
          </div>
          <div className="bg-white rounded-xl p-4 flex items-center gap-3">
            <span className="w-7 h-7 bg-mustard/10 rounded-full flex items-center justify-center text-sm font-display font-bold text-mustard flex-shrink-0">
              {step}
            </span>
            <p className="font-display font-semibold text-chocolate">{instruction}</p>
          </div>
        </div>
        <div className="mt-6 space-y-3">
          <button onClick={onNext} className="btn-primary">
            {isFinal ? 'Done ✓' : <>Next <ChevronRight size={16} className="inline" /></>}
          </button>
          <button onClick={onBack} className="w-full text-center text-sm text-chocolate/40 font-sans py-2">
            Back to Home
          </button>
        </div>
      </div>
    </div>
  )
}
