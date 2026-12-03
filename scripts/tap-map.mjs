#!/usr/bin/env node
/**
 * The tap map, made readable.
 *
 *   npm run tapmap
 *
 * Writes docs/tap-map.md and docs/tap-map.csv from lib/mock-data.ts, which is
 * the only source of truth for what a mother can tap and what it means.
 *
 * This exists because the mapping lives in 71 lines of TypeScript with the
 * signal buried at the end of each one. Every mapping decision so far has been
 * approved by someone who could not see it, and a hand-written doc went stale
 * inside a day. Generated from the source, this one cannot drift: if it
 * disagrees with the app, the app changed and this was not re-run.
 *
 * If an Airtable token is present it also reads the Support Library, so each
 * signal shows what it actually resolves to today — including the signals that
 * resolve to nothing, which are the interesting ones.
 */

import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const read = p => readFileSync(resolve(root, p), 'utf8')

// ─── Env, the same way the other scripts read it ─────────────────────────────
const env = {}
if (existsSync(resolve(root, '.env.local'))) {
  for (const line of read('.env.local').split('\n')) {
    if (!line.includes('=') || line.trim().startsWith('#')) continue
    const i = line.indexOf('=')
    env[line.slice(0, i).trim()] = line.slice(i + 1).trim()
  }
}

// ─── What she sees vs what the data calls it ─────────────────────────────────
// Two vocabularies, and they disagree on the two hardest moods: the internal
// label "Struggling" is what she sees as Overwhelmed.
const UI_LABEL = {
  Great: 'Thriving',
  Good: 'Good',
  Okay: 'Okay',
  Off: 'Struggling',
  Struggling: 'Overwhelmed',
}
const MOOD_ORDER = ['Overwhelmed', 'Struggling', 'Okay', 'Good', 'Thriving']

// ─── Parse lib/mock-data.ts ──────────────────────────────────────────────────
function parseTaps() {
  const src = read('lib/mock-data.ts')
  const taps = []
  let screen = null

  for (const line of src.split('\n')) {
    if (/export const MENTAL_INDICATORS/.test(line)) screen = 'Mind'
    else if (/export const PHYSICAL_INDICATORS/.test(line)) screen = 'Body'
    else if (/export const EMOTIONAL_INDICATORS/.test(line)) screen = 'Heart'

    const m = line.match(
      /indicator_id:\s*(\d+),\s*mood_label:\s*'([^']+)',\s*label:\s*'((?:[^'\\]|\\.)*)'.*?signal:\s*(null|'[^']*')/
    )
    if (!m || !screen) continue

    taps.push({
      id: Number(m[1]),
      moodLabel: m[2],
      mood: UI_LABEL[m[2]] ?? m[2],
      label: m[3].replace(/\\'/g, "'"),
      signal: m[4] === 'null' ? null : m[4].slice(1, -1),
      screen,
    })
  }
  return taps
}

// ─── Optional: what each signal resolves to right now ────────────────────────
async function loadSupports() {
  const token = env.AIRTABLE_TOKEN || env.AIRTABLE_API_KEY || env.AIRTABLE_PAT
  const base = env.AIRTABLE_BASE_ID
  if (!token || !base) return null

  try {
    const out = []
    let offset
    for (let page = 0; page < 20; page++) {
      const url = new URL(`https://api.airtable.com/v0/${base}/${encodeURIComponent('Support Library')}`)
      if (offset) url.searchParams.set('offset', offset)
      const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } })
      if (!res.ok) return null
      const json = await res.json()
      out.push(...json.records)
      offset = json.offset
      if (!offset) break
    }
    // Same filter as getSupportLibrary: a missing tick is always hidden.
    return out
      .filter(r => r.fields.active === true && r.fields.Name && r.fields.Link)
      .map(r => ({
        name: r.fields.Name,
        signals: r.fields.Signals ?? [],
        cost: r.fields.Cost ?? null,
        hardDayOk: r.fields['Hard day OK'] === true,
        stages: r.fields.Stage ?? ['all'],
      }))
  } catch {
    return null
  }
}

/** Every care kit recommendation, so we can show what a signal routes to. */
async function loadRecs() {
  const token = env.AIRTABLE_TOKEN || env.AIRTABLE_API_KEY || env.AIRTABLE_PAT
  const base = env.AIRTABLE_BASE_ID
  if (!token || !base) return null
  try {
    const out = []
    let offset
    for (let page = 0; page < 20; page++) {
      const url = new URL(`https://api.airtable.com/v0/${base}/Recommendations`)
      if (offset) url.searchParams.set('offset', offset)
      const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } })
      if (!res.ok) return null
      const json = await res.json()
      out.push(...json.records)
      offset = json.offset
      if (!offset) break
    }
    return out.filter(r => r.fields.retired !== true).map(r => r.fields)
  } catch {
    return null
  }
}

// ─── The two routing rules, read from source so they cannot drift ────────────

/** SIGNAL_TARGETS in lib/recommendation-engine.ts — signal → kind of rec. */
function parseSignalTargets() {
  const src = read('lib/recommendation-engine.ts')
  const block = src.match(/export const SIGNAL_TARGETS[^=]*=\s*\{([\s\S]*?)\n\}/)
  const out = {}
  if (!block) return out
  // Keys may be bare (overstimulated:) or quoted ('mental load':).
  const re = /(?:'([^']+)'|([A-Za-z][\w]*))\s*:\s*\{\s*types:\s*\[([^\]]*)\],\s*categories:\s*\[([^\]]*)\]\s*\}/g
  let m
  while ((m = re.exec(block[1]))) {
    const list = s => s.split(',').map(x => x.trim().replace(/^'|'$/g, '')).filter(Boolean)
    out[m[1] ?? m[2]] = { types: list(m[3]), categories: list(m[4]) }
  }
  return out
}

/** ANSWERED_BY_CARE_KIT in lib/support-policy.ts — signals the card declines. */
function parseAnsweredByCareKit() {
  const src = read('lib/support-policy.ts')
  const m = src.match(/ANSWERED_BY_CARE_KIT\s*=\s*new Set<Signal>\(\[([^\]]*)\]\)/)
  if (!m) return new Set()
  return new Set(m[1].split(',').map(x => x.trim().replace(/^'|'$/g, '')).filter(Boolean))
}

/** PHASE_MAP — the mood she sees decides which pool of recs she can reach. */
const PHASE_BY_MOOD = {
  Overwhelmed: 'Contain',
  Struggling: 'Stabilize',
  Okay: 'Maintain',
  Good: 'Expand',
  Thriving: 'Anchor',
}
const HARD_DAY = new Set(['Overwhelmed', 'Struggling'])

// ─── Write ───────────────────────────────────────────────────────────────────
const taps = parseTaps()
const supports = await loadSupports()
const recs = await loadRecs()
const SIGNAL_TARGETS = parseSignalTargets()
const ANSWERED_BY_CARE_KIT = parseAnsweredByCareKit()

/**
 * What the care kit does with this tap: the recs its signal boosts, inside the
 * pool her mood actually puts her in. A signal with no SIGNAL_TARGETS entry
 * boosts nothing — the kit still returns a kit, it just does not listen.
 */
function careKitFor(tap) {
  if (!tap.signal) return ''
  const t = SIGNAL_TARGETS[tap.signal]
  if (!t) return 'not routed yet — kit ignores this tap'
  if (!recs) return 'routed (no Airtable token)'
  const phase = PHASE_BY_MOOD[tap.mood]
  const hits = recs.filter(r =>
    r.regulation_phase === phase &&
    (t.types.includes(r.regulation_type) || t.categories.includes(r.category))
  )
  if (hits.length === 0) return `routed, but nothing matches in the ${phase} pool`
  return hits
    .sort((a, b) => a.capacity_level.localeCompare(b.capacity_level))
    .map(r => `#${r.rec_id} ${r.title}`)
    .join(' · ')
}

/** What the support card offers for this tap, with her mood's hard-day filter. */
function supportFor(tap) {
  if (!tap.signal) return ''
  if (ANSWERED_BY_CARE_KIT.has(tap.signal)) return 'declines — the care kit answers this'
  if (!supports) return 'unknown — no Airtable token'
  const hard = HARD_DAY.has(tap.mood)
  const hits = supports.filter(s =>
    s.signals.includes(tap.signal) && (!hard || s.hardDayOk)
  )
  if (hits.length === 0) {
    return hard ? 'nothing — no hard-day-safe option' : 'nothing'
  }
  return hits.map(s => `${s.name}${s.cost ? ` (${s.cost})` : ''}`).join(' · ')
}

/** One word for the kanban: is this tap actually answered by anything? */
function statusFor(tap) {
  if (!tap.signal) return 'no signal'
  const kit = SIGNAL_TARGETS[tap.signal] ? careKitFor(tap) : ''
  const kitAnswers = Boolean(kit) && kit.startsWith('#')
  const sup = supportFor(tap)
  const supAnswers = Boolean(sup) && !sup.startsWith('nothing') &&
    !sup.startsWith('declines') && !sup.startsWith('unknown')
  if (kitAnswers && supAnswers) return 'both'
  if (kitAnswers) return 'care kit only'
  if (supAnswers) return 'support card only'
  return 'NOTHING'
}

const mapped = taps.filter(t => t.signal)
const unmapped = taps.filter(t => !t.signal)

const signals = [...new Set(mapped.map(t => t.signal))].sort()
const bySignal = s => mapped.filter(t => t.signal === s)
  .sort((a, b) => MOOD_ORDER.indexOf(a.mood) - MOOD_ORDER.indexOf(b.mood) || a.id - b.id)

const answerFor = s => {
  if (!supports) return '_unknown — no Airtable token_'
  const hits = supports.filter(x => x.signals.includes(s))
  if (hits.length === 0) return '**nothing**'
  return hits.map(h => `${h.name}${h.cost ? ` (${h.cost})` : ''}`).join(', ')
}

const stamp = new Date().toISOString().slice(0, 10)

let md = `# The tap map\n\n`
md += `_Generated from \`lib/mock-data.ts\` on ${stamp}. Do not edit by hand — run \`npm run tapmap\`._\n\n`
md += `Every option a mother can tap during a check-in, what it means, and what she gets for it.\n\n`
md += `**${mapped.length} of ${taps.length} taps carry a signal.** The rest mean nothing to the engine, which is fine — most of them are positive states.\n\n`

md += `## At a glance\n\n| Signal | Taps | What she gets today |\n|---|---|---|\n`
for (const s of signals) md += `| **${s}** | ${bySignal(s).length} | ${answerFor(s)} |\n`
md += `\n`
if (supports) {
  const dead = signals.filter(s => !supports.some(x => x.signals.includes(s)))
  if (dead.length) {
    md += `> **${dead.length} signal${dead.length === 1 ? '' : 's'} currently resolve to nothing:** ${dead.map(d => `\`${d}\``).join(', ')}.\n`
    md += `> She can say it, and the support card has no answer. Whether that is a gap or the right silence is a judgement call per signal.\n\n`
  }
}

md += `## Where every signal is routed\n\n`
md += `Two engines can answer a tap. The **care kit** is free, instant and hers; the\n`
md += `**support card** points outside the app. A signal routed in neither is a mother\n`
md += `saying something and getting nothing specific back.\n\n`
md += `| Signal | Taps | Care kit routes it? | Support card |\n|---|---|---|---|\n`
for (const s of signals) {
  const routed = SIGNAL_TARGETS[s]
    ? `yes → ${SIGNAL_TARGETS[s].types.join(', ')} / ${SIGNAL_TARGETS[s].categories.join(', ')}`
    : '**no**'
  const card = ANSWERED_BY_CARE_KIT.has(s) ? 'declines, by design' : answerFor(s)
  md += `| **${s}** | ${bySignal(s).length} | ${routed} | ${card} |\n`
}
md += `\n`

md += `## Every tap, by signal\n\n`
for (const s of signals) {
  md += `### ${s}\n\n`
  md += SIGNAL_TARGETS[s]
    ? `Care kit routes this to **${SIGNAL_TARGETS[s].types.join(', ')}** / **${SIGNAL_TARGETS[s].categories.join(', ')}** recs.\n\n`
    : `**The care kit does not route this signal.** She taps it and the kit scores as if she had said nothing.\n\n`
  md += `Support card: ${ANSWERED_BY_CARE_KIT.has(s) ? 'declines, by design — the care kit answers it' : answerFor(s)}\n\n`
  md += `| id | She taps | On the | When she's feeling | Care kit gives her | Support card |\n|---|---|---|---|---|---|\n`
  for (const t of bySignal(s))
    md += `| ${t.id} | ${t.label} | ${t.screen} | ${t.mood} | ${careKitFor(t) || '—'} | ${supportFor(t) || '—'} |\n`
  md += `\n`
}

md += `## Taps that mean nothing to the engine\n\n`
md += `Mostly positive states, where there is nothing to offer and nothing wrong with that.\n\n`
md += `| id | She taps | On the | When she's feeling |\n|---|---|---|---|\n`
for (const t of unmapped.sort((a, b) => MOOD_ORDER.indexOf(a.mood) - MOOD_ORDER.indexOf(b.mood) || a.id - b.id)) {
  md += `| ${t.id} | ${t.label} | ${t.screen} | ${t.mood} |\n`
}

md += `\n## A note on the two mood vocabularies\n\n`
md += `The data calls them Great, Good, Okay, Off, Struggling. She sees Thriving, Good, Okay, Struggling, Overwhelmed.\n\n`
md += `They disagree on the two that matter most: **internal \`Struggling\` is what she sees as Overwhelmed**, and internal \`Off\` is what she sees as Struggling. This table shows what she sees.\n`

writeFileSync(resolve(root, 'docs/tap-map.md'), md)

// CSV — for marking up in Airtable or Notion
const esc = v => `"${String(v ?? '').replace(/"/g, '""')}"`
const ROWS = [...mapped, ...unmapped].sort((a, b) => a.id - b.id)
let csv = 'id,label,screen,mood_she_sees,mood_label_internal,signal,care_kit_routes_to,support_card_offers,routing_status\n'
for (const t of ROWS) {
  csv += [t.id, esc(t.label), t.screen, t.mood, t.moodLabel, esc(t.signal ?? ''),
    esc(careKitFor(t)), esc(supportFor(t)), esc(statusFor(t))].join(',') + '\n'
}
writeFileSync(resolve(root, 'docs/tap-map.csv'), csv)

// ─── Push the routing into the Airtable Tap Map, matched on id ───────────────
// Only the three generated columns are written. Everything else in that table
// is left alone. If the columns do not exist yet, Airtable says so by name and
// we print the exact fix rather than failing silently.
async function pushToAirtable() {
  const token = env.AIRTABLE_TOKEN || env.AIRTABLE_API_KEY || env.AIRTABLE_PAT
  const base = env.AIRTABLE_BASE_ID
  if (!token || !base) return '(no Airtable token — skipped)'
  const H = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }
  const url = `https://api.airtable.com/v0/${base}/${encodeURIComponent('Tap Map')}`

  const existing = []
  let offset
  for (let page = 0; page < 20; page++) {
    const u = new URL(url)
    if (offset) u.searchParams.set('offset', offset)
    const res = await fetch(u, { headers: H })
    if (!res.ok) return `could not read Tap Map (${res.status})`
    const json = await res.json()
    existing.push(...json.records)
    offset = json.offset
    if (!offset) break
  }
  const byId = new Map(existing.map(r => [r.fields.id, r.id]))

  const updates = []
  const missing = []
  for (const t of ROWS) {
    const recId = byId.get(t.id)
    if (!recId) { missing.push(t.id); continue }
    updates.push({
      id: recId,
      fields: {
        care_kit_routes_to: careKitFor(t),
        support_card_offers: supportFor(t),
        routing_status: statusFor(t),
      },
    })
  }

  // 10 per request, and batches are not atomic — report what landed.
  let done = 0
  for (let i = 0; i < updates.length; i += 10) {
    const res = await fetch(url, {
      method: 'PATCH', headers: H,
      body: JSON.stringify({ records: updates.slice(i, i + 10), typecast: true }),
    })
    if (!res.ok) {
      const body = await res.text()
      return `wrote ${done} of ${updates.length}, then failed: ${res.status} ${body.slice(0, 300)}`
    }
    done += updates.slice(i, i + 10).length
  }
  const note = missing.length ? ` (${missing.length} tap ids not in the table: ${missing.join(', ')})` : ''
  return `updated ${done} of ${ROWS.length} rows${note}`
}

const pushed = process.argv.includes('--push') ? await pushToAirtable() : '(not pushed — pass --push)'

console.log(`tap map written`)
console.log(`  docs/tap-map.md   ${taps.length} taps, ${mapped.length} mapped across ${signals.length} signals`)
console.log(`  docs/tap-map.csv`)
if (!supports) console.log(`  (no Airtable token — "what she gets" left unknown)`)
else {
  const dead = signals.filter(s => !supports.some(x => x.signals.includes(s)))
  if (dead.length) console.log(`  ⚠️  support card resolves to nothing: ${dead.join(', ')}`)
}
const unrouted = signals.filter(s => !SIGNAL_TARGETS[s])
if (unrouted.length) console.log(`  ⚠️  care kit does not route: ${unrouted.join(', ')}`)
const nothing = ROWS.filter(t => statusFor(t) === 'NOTHING')
if (nothing.length) console.log(`  ⚠️  ${nothing.length} taps answered by neither engine: ${nothing.map(t => t.id).join(', ')}`)
console.log(`  Airtable Tap Map: ${pushed}`)
