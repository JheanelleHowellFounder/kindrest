/**
 * Where the care kit's time actually goes.
 *
 * Replays the same dependency calls the route makes, in the same order, and
 * times each one. Run from a laptop, so the absolute numbers are not Vercel's
 * numbers — Vercel sits much closer to Supabase. What transfers is the shape:
 * how many round trips there are, which are serial, and which one dominates.
 *
 *   npm run timing:care-kit
 */
const SB = process.env.NEXT_PUBLIC_SUPABASE_URL!
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY!
const AT = `https://api.airtable.com/v0/${process.env.AIRTABLE_BASE_ID}`
const ATK = process.env.AIRTABLE_TOKEN!
const USER = process.env.TIMING_USER_ID!

const sb = (path: string) =>
  fetch(`${SB}/rest/v1/${path}`, { headers: { apikey: KEY, Authorization: `Bearer ${KEY}` } })
const at = (table: string) =>
  fetch(`${AT}/${encodeURIComponent(table)}?pageSize=100`, { headers: { Authorization: `Bearer ${ATK}` } })

const results: { step: string; ms: number; serial: boolean; note?: string }[] = []

async function time(step: string, serial: boolean, fn: () => Promise<unknown>, note?: string) {
  const t = Date.now()
  await fn()
  results.push({ step, ms: Date.now() - t, serial, note })
}

async function main() {
  const shape = process.env.SHAPE ?? 'after'

  if (shape === 'before') {
    // The sequence as it ran before 7 December: 13 serial steps.
    await time('requireUser (auth)', true, () =>
      fetch(`${SB}/auth/v1/user`, { headers: { apikey: KEY, Authorization: `Bearer ${KEY}` } }))
    await time('getFilteredRecommendations → Airtable', true, () => at('Recommendations'))
    await time('recommendation_feedback', true, () =>
      sb(`recommendation_feedback?select=rec_id,rating&user_id=eq.${USER}&order=created_at.desc&limit=50`))
    await time('3 profile reads', true, () => Promise.all([
      sb(`user_preference_profile?select=*&user_id=eq.${USER}`),
      sb(`user_profiles?select=support_people&user_id=eq.${USER}`),
      sb(`journal_profile?select=*&user_id=eq.${USER}`),
    ]))
    await time('getCareKitLines → Airtable', true, () => at('Care Kit Lines'))
    await time('recordCheckin (write)', true, () => sb(`checkins?select=id&user_id=eq.${USER}&limit=1`))
    await time('indicators upsert (write)', true, () =>
      sb(`user_preference_profile?select=user_id&user_id=eq.${USER}`))
    await time('requireUser AGAIN', true, () =>
      fetch(`${SB}/auth/v1/user`, { headers: { apikey: KEY, Authorization: `Bearer ${KEY}` } }),
      'redundant')
    await time('getUserZone', true, () => sb(`user_preference_profile?select=timezone&user_id=eq.${USER}`),
      'same row as the profile read above')
    await time('getStage', true, () => sb(`user_profiles?select=motherhood_stage&user_id=eq.${USER}`),
      'same row as the profile read above')
    await time('loadHistory', true, () =>
      sb(`support_suggestions?select=support_id,action,created_at&user_id=eq.${USER}&order=created_at.desc&limit=500`))
    await time('getSupportLibrary → Airtable', true, () => at('Support Library'))
    await time('checkSafety', true, () => Promise.all([
      sb(`journal_entries?select=content&user_id=eq.${USER}&limit=20`),
      sb(`glimmers?select=body,mood_signal,entry_date&user_id=eq.${USER}&limit=20`),
    ]))
  } else {
    // As it runs now: 5 serial steps. Four reads collapsed into one trip, the
    // second auth call and the two duplicate single-column reads gone, the two
    // writes together, and the support branch running alongside the rest
    // instead of after it.
    await time('requireUser (auth, kept for later)', true, () =>
      fetch(`${SB}/auth/v1/user`, { headers: { apikey: KEY, Authorization: `Bearer ${KEY}` } }))

    await time('candidates + feedback + 3 profiles', true, () => Promise.all([
      at('Recommendations'),
      sb(`recommendation_feedback?select=rec_id,rating&user_id=eq.${USER}&order=created_at.desc&limit=50`),
      sb(`user_preference_profile?select=preferred_categories,avoided_categories,preferred_effort,strong_regulation_types,total_checkins,timezone&user_id=eq.${USER}`),
      sb(`user_profiles?select=support_people,motherhood_stage&user_id=eq.${USER}`),
      sb(`journal_profile?select=what_helps,recurring_triggers&user_id=eq.${USER}`),
    ]), 'five reads, one round trip; zone and stage ride along')

    // From here the support branch runs alongside the rest.
    const support = (async () => {
      await sb(`support_suggestions?select=support_id,action,created_at&user_id=eq.${USER}&order=created_at.desc&limit=500`)
      await at('Support Library')
      await Promise.all([
        sb(`journal_entries?select=content&user_id=eq.${USER}&limit=20`),
        sb(`glimmers?select=body,mood_signal,entry_date&user_id=eq.${USER}&limit=20`),
      ])
    })()

    await time('getCareKitLines → Airtable', true, () => at('Care Kit Lines'))
    await time('both writes together', true, () => Promise.all([
      sb(`checkins?select=id&user_id=eq.${USER}&limit=1`),
      sb(`user_preference_profile?select=user_id&user_id=eq.${USER}`),
    ]))
    await time('await the support branch', true, () => support,
      'history → library → safety, already running; usually finished by now')
  }

  const total = results.reduce((a, r) => a + r.ms, 0)
  const width = Math.max(...results.map(r => r.step.length))
  console.log(`\n${process.env.SHAPE ?? 'after'}: ${results.length} serial steps, ${total}ms total from this laptop\n`)
  for (const r of results) {
    const bar = '█'.repeat(Math.max(1, Math.round(r.ms / 10)))
    console.log(`  ${r.step.padEnd(width)}  ${String(r.ms).padStart(5)}ms  ${bar}`)
    if (r.note) console.log(`  ${' '.repeat(width)}         ↳ ${r.note}`)
  }
  console.log(`\n  ${'TOTAL'.padEnd(width)}  ${String(total).padStart(5)}ms`)
}
main()
