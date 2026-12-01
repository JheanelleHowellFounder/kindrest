# Work B — what exists today

*Read-only audit, 25 November 2026. No code and no data changed.*

Everywhere a mother writes text, and what happens to it.

---

## 1. Where her text is saved

There are **four** places she writes, plus one where other people write about her.

| Where | Table | Key columns | Rows today |
|---|---|---|---|
| Journal page (`/journal`) | `journal_entries` | `content`, `source`, `prompt`, `entry_date` | 25 across all sources |
| Check-in → "I'm not sure, let's write it out" | `journal_entries` | same, `source = 'unknown_door'` | 8 |
| Check-in → a Reflection rec's write-box | `journal_entries` | same, `source = 'reflective_rec'` | 10 |
| Daily glimmer (home screen) | `glimmers` | `body`, `prompt_id`, `prompt_text`, `mood_signal`, `responded` | 19 |
| *Love Notes (written by her people, not her)* | `village_notes` | `from_name`, `body` | 3 |

**`journal_entries` full columns**
`id · user_id · content · input_method · sentiment_label · emotions_detected · entry_date · created_at · source · prompt`

`source` in use: `reflective_rec` 10 · `unknown_door` 8 · `journal_prompted` 4 · `journal` 3.
`prompt` holds the starter she tapped, and is deliberately kept out of `content` so the entry stays in her words.

**`glimmers` full columns**
`id · user_id · prompt_id · prompt_text · body · responded · entry_date · created_at · mood_signal`

`mood_signal` in use: `answered` 12 · `quiet` 3 · `heavy` 3 · null 1 (predates the column).
Unique on `(user_id, entry_date)` — re-answering upserts, so there is one glimmer per day and no history of edits.

Both tables date `entry_date` in **her** timezone via `lib/days.ts`, falling back to UTC when we don't know it.

---

## 2. What is sent to the Anthropic API

**One call site in the entire app:** `app/api/journal-entry/route.ts`, function `updateJournalProfile`.

| | |
|---|---|
| Model | `claude-haiku-4-5-20251001` |
| Max tokens | 400 |
| Sent | the single new entry's `content`, plus the existing profile summary as context |
| When | after **every** journal save, from every door |
| Blocking? | No — fire-and-forget, failures logged and swallowed |

**Glimmers are never sent anywhere.** Neither is anything else. No synthesis, no reflection generation, no care-kit copy — the care kit's line comes from the Airtable `Care Kit Lines` table and stopped being a Claude call in September.

So: her journal text goes to Anthropic; her glimmer text does not.

---

## 3. Themes and tags

**Two fields exist for this and both are dead.**

| Field | Type | Populated |
|---|---|---|
| `journal_entries.sentiment_label` | text | **0 of 25** |
| `journal_entries.emotions_detected` | array | **0 of 25** (all `[]`) |

Nothing writes to either. They are leftovers from an earlier design.

The only extraction that actually happens is into `journal_profile` (below), and it has **no controlled vocabulary** — Haiku returns free-text phrases. Real stored values include `"gratitude practice"`, `"acknowledging small wins"`. The prompt asks for "short category-like phrases … general and reusable", but nothing validates or constrains them, and they are not mapped to the recommendation categories, the six Rest Card themes, or anything else in the product.

---

## 4. `journal_profile`

A single row per mother, upserted on `user_id`.

| Column | Holds |
|---|---|
| `patterns_summary` | 1–2 sentences on her emotional cycles |
| `recurring_triggers` | free-text phrases |
| `what_helps` | free-text phrases, used in scoring |
| `current_thread` | one sentence on what is alive for her now |
| `tone_notes` | one sentence on how she communicates |
| `last_updated` | timestamp |

**Updated** after every journal save, in the background, by the Haiku call above.

**Read** by `app/api/care-kit/route.ts:146` and fed into `lib/recommendation-engine.ts` as `whatHelps` and `recurringTriggers`, where it influences which recommendations she is offered.

**Coverage is thin: 2 rows, for 3 mothers who have ever written an entry.** With 25 entries total, this feature has barely run. Worth knowing before anything is built on top of it.

---

## 5. Safety

`lib/safety.ts` — three levels, `none` / `distress` / `danger`, danger checked first and winning outright. Smart quotes are normalised first so a phone keyboard can't defeat a pattern.

**It runs on the client in three places and on the server in one:**

| Where | File | What she sees |
|---|---|---|
| Journal save | `JournalScreen.tsx:102` | `CrisisCard` / `GentleCard` instead of the affirmation |
| Check-in "I'm not sure" door | `CheckInFlow.tsx:269` | same two cards |
| Reflection rec write-box | `CheckInFlow.tsx:293` | same two cards, per rec |
| Glimmer save | `GlimmerHome.tsx:158` | same two cards |
| Glimmer, **server side** | `app/api/glimmer/route.ts:72` | `detectCrisisLanguage`, returns `crisis` in the response |

**On danger** — `CrisisCard`: dark card, **988 Suicide & Crisis Lifeline (call or text)**, plus further lines and a closing italic note.

**On distress** — `GentleCard`: deliberately quieter, warmline leads, **no 911**, no alarm.

Her text always saves either way. `GlimmerHome.tsx:158` carries the comment *"still saves either way — never silence her"*, and the glimmer route saves before and independently of the crisis flag.

`CrisisCard` also renders on `OrganizationsPage` as static content, unrelated to anything she wrote.

---

## 6. What renders immediately after

**After she saves a journal entry** (`JournalScreen.tsx`), exactly one of three, in priority order:

1. `CrisisCard` — if danger
2. `GentleCard` — if distress
3. The affirmation block — one of ten `JOURNAL_AFFIRMATIONS`, picked at random, in a mustard-tinted panel with a 🤎

Then: the box clears, the chosen prompt clears, and a fresh starter is offered. The entry list is **not** shown — `/journal` writes, History reads.

**After the care kit appears** (`CheckInFlow.tsx`), top to bottom:

1. `careKitHeader` — the hand-written line from Airtable `Care Kit Lines`
2. The recommendation cards — **all but one**, first styled primary (chocolate), rest secondary and tap-to-expand. Per-card: `people[rec_id]` line where relevant, feedback row, and for a Reflection rec an inline textarea
3. **"Want more?"** — reveals the held-back card; fires `care_kit_expanded`
4. Footer — "Back to Home", and "Something else"

On a hard day a `showedUp.done` line replaces the feedback confirmation on one card, and a `showedUp.leaving` moment appears before navigating home.

---

## 7. Can a new Airtable table use the `getRestCardSquares` pattern?

**Yes.** `fetchTable<T>(tableName)` in `lib/airtable.ts` is generic — a new table needs an interface, a `fetchTable` call and a mapping function, same as the four tables already using it.

**Limits to know:**

| | |
|---|---|
| **Pagination** | 100 rows/page, followed via `offset`, hard stop at **20 pages = 2000 rows**, then a console warning |
| **Cache** | `REVALIDATE_SECONDS` per table name; default **600s**, founder-edited tables set to **60s** |
| **Cache survives deploys** | On Vercel, redeploying does **not** clear it. A new row can stay invisible for the full window and look exactly like broken code |
| **Unticked checkboxes are omitted entirely** | "unticked" and "column doesn't exist" are identical on the wire. `getRestCardSquares` probes with `records.some(r => r.fields.active !== undefined)`; `getRecommendations` avoids the problem by naming its column `retired` so absent means live |
| **Token** | Can read schema and read/write records. **Cannot create tables, columns or select options** — those are manual |
| **Failure mode** | A non-OK response returns whatever was fetched so far rather than throwing. Partial data, no error surfaced |
| **`cache()`** | Wrapped in React's `cache()`, so these helpers cannot be imported outside a Next request — relevant for scripts |

---

## 8. Is the guide up to date with this week's work?

**Yes.** `docs/KINDREST_MVP_TECHNICAL_GUIDE.md`, last updated 24 November, covers all three:

| This week | Covered |
|---|---|
| Recs audit | *The Recommendations Reset* section, with the capacity-1 finding and the verdict counts |
| `retired` checkbox | Same section — why it is `retired` and not `active`, and the 3-of-66 failure the inverted rule would have caused |
| Care kit leading with one item | Same section, with the per-mood table and the `care_kit_expanded` note |
| `app/demo-support` deletion | Recorded |
| Guide moved into the repo | `docs/`, committed as `8a2f8cd` |

**One gap worth noting:** the guide still has a section headed *"The 45 Recommendations"* with a correction banner above it, rather than being rewritten. The count is now 66 rows / 63 live.

---

## Things found along the way, not asked for

- **`sentiment_label` and `emotions_detected` are dead columns.** Nothing has ever written to them.
- **`journal_profile` has 2 rows.** It feeds recommendation scoring, so scoring personalisation is effectively off for everyone else.
- **Only 3 mothers have ever written a journal entry**, across 25 entries.
- **Glimmer text is never analysed**, only stored with a three-way `mood_signal` the client sets.
