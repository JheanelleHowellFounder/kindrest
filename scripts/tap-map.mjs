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
      .map(r => ({ name: r.fields.Name, signals: r.fields.Signals ?? [], cost: r.fields.Cost ?? null }))
  } catch {
    return null
  }
}

// ─── Write ───────────────────────────────────────────────────────────────────
const taps = parseTaps()
const supports = await loadSupports()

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

md += `## Every tap, by signal\n\n`
for (const s of signals) {
  md += `### ${s}\n\n`
  md += `Answers today: ${answerFor(s)}\n\n`
  md += `| id | She taps | On the | When she's feeling |\n|---|---|---|---|\n`
  for (const t of bySignal(s)) md += `| ${t.id} | ${t.label} | ${t.screen} | ${t.mood} |\n`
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
let csv = 'id,label,screen,mood_she_sees,mood_label_internal,signal,answers_today\n'
for (const t of [...mapped, ...unmapped].sort((a, b) => a.id - b.id)) {
  csv += [t.id, esc(t.label), t.screen, t.mood, t.moodLabel, esc(t.signal ?? ''),
    esc(t.signal ? answerFor(t.signal).replace(/\*\*/g, '') : '')].join(',') + '\n'
}
writeFileSync(resolve(root, 'docs/tap-map.csv'), csv)

console.log(`tap map written`)
console.log(`  docs/tap-map.md   ${taps.length} taps, ${mapped.length} mapped across ${signals.length} signals`)
console.log(`  docs/tap-map.csv`)
if (!supports) console.log(`  (no Airtable token — "what she gets" left unknown)`)
else {
  const dead = signals.filter(s => !supports.some(x => x.signals.includes(s)))
  if (dead.length) console.log(`  ⚠️  resolving to nothing: ${dead.join(', ')}`)
}
