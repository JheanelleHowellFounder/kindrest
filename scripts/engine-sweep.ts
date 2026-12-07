/**
 * Run the real support decision over every row of the test guide.
 *
 * Uses the real library from Airtable, the real ordering in support-policy,
 * and the real history mapping — only the readers are injected, which is what
 * they exist for. It cannot see her screen, so it proves the decision and not
 * the rendering.
 *
 *   npm run sweep:engine
 */
import { runSupportDecision, type SupportHistory } from '@/lib/support-policy'
import type { SupportItem } from '@/lib/airtable'   // type-only: erased, so airtable's cache() never runs
import { signalsFromLabels } from '@/lib/mock-data'
import { withJournalPrompt } from '@/lib/journal-prompts'

const BASE = 'https://api.airtable.com/v0'

async function loadPool(): Promise<SupportItem[]> {
  const url = `${BASE}/${process.env.AIRTABLE_BASE_ID}/${encodeURIComponent('Support Library')}?pageSize=100`
  const res = await fetch(url, { headers: { Authorization: `Bearer ${process.env.AIRTABLE_TOKEN}` } })
  if (!res.ok) throw new Error(`Airtable ${res.status}`)
  const json = await res.json() as { records: { id: string; fields: Record<string, any> }[] }
  return json.records
    .filter(r => r.fields.active === true)
    .map(r => ({
      id: r.id,
      name: (r.fields.Name ?? '').trim(),
      signals: (r.fields.Signals ?? []).map((s: string) => s.trim()),
      kind: (r.fields.Kind ?? '').trim(),
      mode: (r.fields.Mode ?? '').trim(),
      cost: r.fields.Cost?.trim() || null,
      effort: r.fields.Effort?.trim() || null,
      stages: (r.fields.Stage ?? []).map((s: string) => s.trim()),
      hardDayOk: r.fields['Hard day OK'] === true,
      clinicalReview: r.fields['Clinical Review'] === true,
      link: r.fields.Link?.trim() || null,
      whyItHelps: r.fields['Why it helps']?.trim() || null,
    }) as SupportItem)
    .filter(s => s.name && s.link && s.signals.length > 0)
}

const clean = (over: Partial<SupportHistory> = {}): SupportHistory => ({
  shownToday: false, cooling: new Set(), softNo: new Set(), dismissed: new Set(), ...over,
})

interface Row {
  n: string
  mood: string
  taps: string[]
  expect: string | null          // substring of the card name, or null for no card
  history?: Partial<SupportHistory>
  unsafe?: boolean
  supportTest?: boolean
  restSquares?: boolean
  note?: string
}

const ROWS: Row[] = [
  { n: '1',  mood: 'struggling',  taps: ["I'm touched out"], expect: 'Loop Engage 2',
    note: 'was null while overstimulated was excluded; now the hard-day tick decides' },
  { n: '2',  mood: 'overwhelmed', taps: ['I feel disconnected from myself'], expect: 'Your Journal: who you are' },
  { n: '3',  mood: 'overwhelmed', taps: ["I'm completely on autopilot"], expect: 'Your Journal: who you are' },
  { n: '4',  mood: 'struggling',  taps: ['I feel behind on everything'], expect: 'Your Journal' },
  { n: '5',  mood: 'overwhelmed', taps: ['I feel alone in this'], expect: null, note: 'stage gate decides; any PSI row is also a pass' },
  { n: '6',  mood: 'overwhelmed', taps: ["I haven't slept enough"], expect: 'Ask your village' },
  { n: '7',  mood: 'struggling',  taps: ["I'm tight and sore all over"], expect: 'SunnyBay' },
  { n: '8',  mood: 'struggling',  taps: ['Headache or physical discomfort'], expect: 'SunnyBay' },
  { n: '9',  mood: 'overwhelmed', taps: ['I can feel the stress in my body'], expect: 'SunnyBay' },
  { n: '10', mood: 'overwhelmed', taps: ["I haven't eaten much today"], expect: 'Give InKind' },
  { n: '11', mood: 'okay',        taps: ['Lots to think about'], expect: 'Your Journal' },
  { n: '12', mood: 'okay',        taps: ["I'm a bit on autopilot"], expect: 'Your Journal: who you are' },
  { n: '13', mood: 'okay',        taps: ['My shoulders are tight'], expect: 'SunnyBay' },
  { n: '13b',mood: 'okay',        taps: ["I'm the default for everything"], expect: 'Maple',
    note: 'her new tap — the only Okay-day route to household/partner' },
  { n: '13c',mood: 'okay',        taps: ["I'm the default for everything", 'Lots to think about'],
    expect: 'Your Journal', note: 'mental load outranks household/partner, by design' },
  { n: '14', mood: 'good',        taps: ['Feeling hopeful'], expect: 'Rest Card Bingo', restSquares: false },
  { n: '14b',mood: 'good',        taps: ['Feeling hopeful'], expect: 'Your Rest Card', restSquares: true },
  { n: '15', mood: 'thriving',    taps: ['I feel clear and focused'], expect: 'Rest Card Bingo', restSquares: false },

  // The day-and-history rows. Same engine, histories constructed rather than waited for.
  { n: '20', mood: 'good', taps: ['Feeling hopeful'], expect: null,
    history: { shownToday: true }, supportTest: false, note: 'second run of the day' },
  { n: '21', mood: 'good', taps: ['Feeling hopeful'], expect: 'Rest Card Bingo',
    history: { cooling: new Set(['ALL']) }, supportTest: false,
    note: 'affirmations are exempt from the cooldown' },
  { n: '23', mood: 'overwhelmed', taps: ['I feel disconnected from myself'], expect: null,
    unsafe: true, supportTest: true, note: 'safety beats the test flag' },
]

/** Row 5 turns entirely on her stage, so run it against every one. */
const STAGES = ['pregnant', 'newborn', 'infant', 'toddler', 'preschool', 'school age', null]

/** Rows 22 and 22b: a dismissal, then the day after. */
const DISMISS = { mood: 'okay', taps: ['I feel a bit invisible today'] }

async function main() {
  const pool = await loadPool()
  let pass = 0, fail = 0
  console.log(`library: ${pool.length} active rows\n`)

  for (const row of ROWS) {
    // cooling: new Set(['ALL']) means "cool everything", for row 21.
    const hist = clean(row.history)
    if (hist.cooling.has('ALL')) hist.cooling = new Set(pool.map(s => s.id))

    const signals = signalsFromLabels(row.taps)
    const got = await runSupportDecision(
      { signals, mood: row.mood, stage: 'all', isSwap: false, supportTest: row.supportTest ?? true },
      {
        loadHistory: async () => hist,
        loadPool: async () => pool,
        checkSafety: async () => row.unsafe === true,
        hasRestSquares: async () => row.restSquares === true,
      },
    )
    const card = got ? withJournalPrompt(got) : null
    const name = card?.name ?? '(no card)'

    const ok = row.expect === null ? card === null : name.includes(row.expect)
    // Row 5's stage gate makes either answer correct; report, never fail it.
    const soft = row.n === '5'
    if (ok || soft) pass++; else fail++
    console.log(
      `${(ok ? 'PASS' : soft ? 'INFO' : 'FAIL').padEnd(5)} ${row.n.padEnd(4)} ` +
      `${row.mood.padEnd(12)} signals=[${signals.join(', ') || '—'}] -> ${name}` +
      (row.note ? `\n           ${row.note}` : '') +
      (card?.link ? `\n           ${card.link}` : ''),
    )
  }
  // ── Row 5: the stage gate, every stage ────────────────────────────────────
  console.log('\nrow 5 — overwhelmed + "I feel alone in this", by stage:')
  for (const stage of STAGES) {
    const got = await runSupportDecision(
      { signals: signalsFromLabels(['I feel alone in this']), mood: 'overwhelmed', stage, isSwap: false, supportTest: true },
      { loadHistory: async () => clean(), loadPool: async () => pool,
        checkSafety: async () => false, hasRestSquares: async () => false },
    )
    console.log(`      ${String(stage ?? '(unknown)').padEnd(12)} -> ${got?.name ?? '(no card)'}`)
  }

  // ── Rows 22 / 22b: the dismissal, and the day after ───────────────────────
  console.log('\nrows 22 / 22b — dismissal, flag off:')
  const first = await runSupportDecision(
    { signals: signalsFromLabels(DISMISS.taps), mood: DISMISS.mood, stage: 'all', isSwap: false, supportTest: false },
    { loadHistory: async () => clean(), loadPool: async () => pool,
      checkSafety: async () => false, hasRestSquares: async () => false },
  )
  console.log(`      22   day one          -> ${first?.name ?? '(no card)'}`)
  const sameDay = await runSupportDecision(
    { signals: signalsFromLabels(DISMISS.taps), mood: DISMISS.mood, stage: 'all', isSwap: false, supportTest: false },
    { loadHistory: async () => clean({ shownToday: true, dismissed: new Set([first!.id]) }), loadPool: async () => pool,
      checkSafety: async () => false, hasRestSquares: async () => false },
  )
  console.log(`      —    same day redo    -> ${sameDay?.name ?? '(no card)'}  (the daily cap, not the dismissal — why 22b exists)`)
  const nextDay = await runSupportDecision(
    { signals: signalsFromLabels(DISMISS.taps), mood: DISMISS.mood, stage: 'all', isSwap: false, supportTest: false },
    { loadHistory: async () => clean({ dismissed: new Set([first!.id]), cooling: new Set([first!.id]) }), loadPool: async () => pool,
      checkSafety: async () => false, hasRestSquares: async () => false },
  )
  const held = nextDay?.id !== first!.id
  console.log(`      22b  next day         -> ${nextDay?.name ?? '(no card)'}  ${held ? 'PASS — different card, dismissal held' : 'FAIL — dismissed card came back'}`)
  if (held) pass++; else fail++

  console.log(`\n${pass} pass, ${fail} fail`)
  if (fail > 0) process.exitCode = 1
}
main()
