/**
 * Which care kit cards count as "already asked her to write"?
 *
 *   npm run audit:writing
 *
 * Run this after rewording any recommendation. The predicate reads the
 * founder's own copy, because Airtable has no field for the medium, so a
 * reword can change the answer — and the answer decides whether the journal
 * support card asks her its own question or carries the kit's.
 *
 * Unit tests pin the cards that shaped the rule, but only against fixtures.
 * This is the one check that runs against what is actually live.
 */

import { readFileSync } from 'node:fs'
import { worthCarryingToJournal } from '../lib/journal-prompts'

interface Rec {
  rec_id?: number
  title?: string
  description?: string
  category?: string
  regulation_phase?: string
  retired?: boolean
}

function loadEnv() {
  for (const line of readFileSync('.env.local', 'utf8').split('\n')) {
    const i = line.indexOf('=')
    if (i > 0 && !line.trim().startsWith('#')) {
      process.env[line.slice(0, i).trim()] ??= line.slice(i + 1).trim()
    }
  }
}

async function fetchAll(table: string, key: string, base: string): Promise<Rec[]> {
  const out: Rec[] = []
  let offset = ''
  do {
    const url = new URL(`https://api.airtable.com/v0/${base}/${encodeURIComponent(table)}`)
    url.searchParams.set('pageSize', '100')
    if (offset) url.searchParams.set('offset', offset)
    const res = await fetch(url, { headers: { Authorization: `Bearer ${key}` } })
    if (!res.ok) throw new Error(`${table}: ${res.status} ${(await res.text()).slice(0, 200)}`)
    const json = await res.json() as { records: { fields: Rec }[]; offset?: string }
    out.push(...json.records.map(r => r.fields))
    offset = json.offset ?? ''
  } while (offset)
  return out
}

async function main() {
  loadEnv()
  const key = process.env.AIRTABLE_API_KEY ?? process.env.AIRTABLE_TOKEN
  const base = process.env.AIRTABLE_BASE_ID
  if (!key || !base) {
    console.error('Missing AIRTABLE_API_KEY / AIRTABLE_BASE_ID in .env.local')
    process.exit(1)
  }

  const live = (await fetchAll('Recommendations', key, base)).filter(r => !r.retired)
  const writing = live.filter(worthCarryingToJournal)

  console.log(`${live.length} live recommendations · ${writing.length} hold a question worth carrying\n`)
  for (const r of writing) {
    console.log(`  #${String(r.rec_id).padEnd(4)} [${String(r.regulation_phase).padEnd(10)}] ${r.title}`)
  }

  // A card that mentions a medium but is not counted is worth a human glance:
  // this is where a reword would show up.
  const mentions = live.filter(r => {
    const t = `${r.title ?? ''} ${r.description ?? ''}`.toLowerCase()
    return /write|paper|jot|journal|voice|out loud/.test(t)
  })
  const borderline = mentions.filter(r => !worthCarryingToJournal(r))
  if (borderline.length > 0) {
    console.log(`\n  Mentions a medium but not carried — these should all be actions`)
    console.log(`  with nothing to answer (speaking, texting, reading, colouring):`)
    for (const r of borderline) {
      console.log(`  #${String(r.rec_id).padEnd(4)} ${r.title}`)
    }
  }

  console.log(`\nIf any line above looks wrong, the rule is in lib/journal-prompts.ts`)
  console.log(`(worthCarryingToJournal) and its tests are in lib/journal-prompts.test.ts.`)
}

main().catch(err => {
  console.error(err instanceof Error ? err.message : err)
  process.exit(1)
})
