/**
 * Is the engine's logic actually applied everywhere, and does the data still
 * fit it?
 *
 * The sweep (engine-sweep.ts) asks "does the engine decide correctly". This
 * asks the quieter question: has anything drifted out from under it — a signal
 * no row answers, a priority list missing an entry, a cost or effort value
 * Airtable allows but the ordering has never heard of, a reachable row that
 * can never actually win.
 *
 *   npm run audit:engine
 */
import { SUPPORT_SIGNALS_FOR_AUDIT as ALL_SIGNALS, SIGNAL_PRIORITY_FOR_AUDIT as PRIORITY,
  ANSWERED_BY_CARE_KIT_FOR_AUDIT as ANSWERED, COST_ORDER_FOR_AUDIT as COSTS,
  EFFORT_ORDER_FOR_AUDIT as EFFORTS, HARD_DAY_MOODS_FOR_AUDIT as HARD_DAYS,
  chooseSupport } from '@/lib/support-policy'
import type { SupportItem } from '@/lib/airtable'   // type-only: erased, so airtable's cache() never runs
import { MENTAL_INDICATORS, PHYSICAL_INDICATORS, EMOTIONAL_INDICATORS, MOODS } from '@/lib/mock-data'

const BASE = 'https://api.airtable.com/v0'
let problems = 0
const fail = (m: string) => { problems++; console.log(`  FAIL  ${m}`) }
const warn = (m: string) => { console.log(`  WARN  ${m}`) }
const ok   = (m: string) => { console.log(`  ok    ${m}`) }

async function airtable(table: string) {
  const url = `${BASE}/${process.env.AIRTABLE_BASE_ID}/${encodeURIComponent(table)}?pageSize=100`
  const res = await fetch(url, { headers: { Authorization: `Bearer ${process.env.AIRTABLE_TOKEN}` } })
  if (!res.ok) throw new Error(`${table}: Airtable ${res.status}`)
  return (await res.json() as { records: { id: string; fields: Record<string, any> }[] }).records
}

function toPool(records: { id: string; fields: Record<string, any> }[]): SupportItem[] {
  return records
    .filter(r => r.fields.active === true)
    .map(r => ({
      id: r.id, name: (r.fields.Name ?? '').trim(),
      signals: (r.fields.Signals ?? []).map((s: string) => s.trim()),
      kind: (r.fields.Kind ?? '').trim(), mode: (r.fields.Mode ?? '').trim(),
      cost: r.fields.Cost?.trim() || null, effort: r.fields.Effort?.trim() || null,
      stages: (r.fields.Stage ?? []).map((s: string) => s.trim()),
      hardDayOk: r.fields['Hard day OK'] === true,
      clinicalReview: r.fields['Clinical Review'] === true,
      link: r.fields.Link?.trim() || null,
      whyItHelps: r.fields['Why it helps']?.trim() || null,
    }) as SupportItem)
    .filter(s => s.name && s.link && s.signals.length > 0)
}

async function main() {
  const records = await airtable('Support Library')
  const pool = toPool(records)
  const taps = [...MENTAL_INDICATORS, ...PHYSICAL_INDICATORS, ...EMOTIONAL_INDICATORS]
  const tapped = new Set(taps.map(t => t.signal).filter(Boolean) as string[])

  console.log(`library: ${pool.length} active rows of ${records.length}; taps: ${taps.length}\n`)

  // ── 1. The priority list must cover every signal, or a tap routes nowhere ──
  console.log('1. every signal is in SIGNAL_PRIORITY')
  for (const s of ALL_SIGNALS) {
    if (!PRIORITY.includes(s)) fail(`"${s}" is a signal but not in SIGNAL_PRIORITY — a tap carrying it can never pick a card`)
  }
  for (const s of PRIORITY) {
    if (!ALL_SIGNALS.includes(s)) fail(`SIGNAL_PRIORITY lists "${s}", which is not a signal`)
  }
  if (PRIORITY.length === new Set(PRIORITY).size) ok(`${PRIORITY.length} signals, no duplicates`)
  else fail('SIGNAL_PRIORITY has a duplicate')

  // ── 2. Every signal a tap can emit has somewhere to go ────────────────────
  console.log('\n2. every tapped signal has a live row (or is answered by the kit)')
  for (const s of Array.from(tapped).sort()) {
    const rows = pool.filter(p => p.signals.includes(s))
    if (ANSWERED.has(s as any)) { ok(`"${s}" — answered by the care kit on purpose`); continue }
    if (rows.length === 0) fail(`"${s}" is tappable but no active row answers it — silence she cannot tell from a bug`)
    else ok(`"${s}" — ${rows.length} row(s)`)
  }

  // ── 3. Hard days: every hard-day signal needs a Hard day OK row ───────────
  console.log('\n3. hard days have something to offer')
  const hardSignals = new Set(taps
    .filter(t => HARD_DAYS.has((MOODS.find(m => m.mood_label === t.mood_label)?.ui_label ?? '').toLowerCase()))
    .map(t => t.signal).filter(Boolean) as string[])
  for (const s of Array.from(hardSignals).sort()) {
    if (ANSWERED.has(s as any)) { ok(`"${s}" — kit answers it`); continue }
    const rows = pool.filter(p => p.signals.includes(s) && p.hardDayOk)
    if (rows.length === 0) warn(`"${s}" is tappable on a hard day but no Hard day OK row answers it — always silence`)
    else ok(`"${s}" — ${rows.length} hard-day row(s)`)
  }

  // ── 4. Airtable values the ordering has never heard of ────────────────────
  console.log('\n4. every Cost and Effort value is ranked')
  for (const p of pool) {
    if (p.cost && !(p.cost in COSTS)) fail(`"${p.name}": Cost "${p.cost}" is not in COST_ORDER — sorts as unknown, i.e. last`)
    if (p.effort && !(p.effort in EFFORTS)) fail(`"${p.name}": Effort "${p.effort}" is not in EFFORT_ORDER — sorts as unknown`)
    if (!p.effort) warn(`"${p.name}": no Effort set — sorts behind every row that has one`)
    if (!p.cost) warn(`"${p.name}": no Cost set — sorts behind every row that has one`)
  }
  ok('checked')

  // ── 5. Reachability — and the difference between losing and being dead ────
  //
  // An earlier version of this check ran every combination against a clean
  // history and called anything that did not win "unreachable". That was
  // wrong and it misled a decision: the 5-day shown-cooldown hands the next
  // row its turn, so a row that always comes second is still shown, just
  // later. The two cases have to be told apart, because one is a tradeoff and
  // the other is a row that can never appear at all.
  console.log('\n5. reachability: outright, and once the cooldowns rotate')
  const clean = () => ({ shownToday: false, cooling: new Set<string>(), softNo: new Set<string>(), dismissed: new Set<string>() })
  const stages = ['pregnant', 'newborn', 'infant', 'toddler', 'preschool', 'school_age', null]
  const moods = MOODS.map(m => m.ui_label.toLowerCase())

  const firstChoice = new Set<string>()   // wins from a clean history
  const everShown = new Set<string>()     // wins once the winners above it cool

  for (const mood of moods) {
    for (const stage of stages) {
      for (const sig of Array.from(tapped)) {
        for (const squares of [true, false]) {
          // Keep picking the same combination, cooling each winner as it is
          // shown, until nothing is left. That is what a run of days does.
          const cooling = new Set<string>()
          for (let round = 0; round < pool.length + 1; round++) {
            const got = chooseSupport({
              signals: [sig as any], mood, stage, pool, isSwap: false, unsafe: false,
              ...clean(), cooling: new Set(cooling), supportTest: false, hasRestSquares: squares,
            })
            if (!got) break
            if (round === 0) firstChoice.add(got.id)
            everShown.add(got.id)
            cooling.add(got.id)
          }
        }
      }
    }
  }

  for (const p of pool) {
    if (!everShown.has(p.id)) {
      fail(`"${p.name}" is active but can never appear on any day, for any mood, stage or tap — not even once every row above it is cooling`)
    } else if (!firstChoice.has(p.id)) {
      ok(`"${p.name}" — never first choice, shown once the row above it cools`)
    } else {
      ok(`"${p.name}" — first choice somewhere`)
    }
  }
  console.log(`        ${firstChoice.size} first choice, ${everShown.size - firstChoice.size} second in line, ${pool.length - everShown.size} unreachable, of ${pool.length} active`)

  // ── 6. Links: in-app rows must really be in-app ────────────────────────────
  console.log('\n6. in-app links point into the app')
  for (const p of pool) {
    const l = p.link ?? ''
    if (/kindrest\.co/.test(l) && !/^https?:\/\/(www\.)?kindrest\.co\//.test(l) && !l.startsWith('/'))
      fail(`"${p.name}": link mentions kindrest.co but is not a usable in-app URL — ${l}`)
    if (!/^https?:\/\//.test(l) && !l.startsWith('/'))
      fail(`"${p.name}": link is neither absolute nor rooted — ${l} — sorts as off-app`)
  }
  ok('checked')

  console.log(problems === 0 ? '\nno failures' : `\n${problems} failure(s)`)
  if (problems > 0) process.exitCode = 1
}
main()
