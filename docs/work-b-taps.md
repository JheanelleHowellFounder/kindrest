# Work B — what she taps

*Read-only audit, 1 December 2026. No code and no data changed.*

---

## Before the list: where it actually lives

**`lib/mock-data.ts`** — `MOODS`, `MENTAL_INDICATORS`, `PHYSICAL_INDICATORS`, `EMOTIONAL_INDICATORS`. Imported directly by `components/check-in/CheckInFlow.tsx:6`.

**Not Airtable.** `getMoods()` and `getIndicators()` exist in `lib/airtable.ts:287` and `:301` and read Airtable `Mood` and `Indicators` tables — **and nothing calls either one.** Both are dead code, and the Airtable tables behind them are stale: `Indicators` holds 29 rows against the file's 73, uses different wording, and carries four junk rows with every field empty.

Editing those Airtable tables changes nothing in the app. Changing what a mother taps means editing a TypeScript file and deploying.

### Three mood vocabularies, which matters for any mapping

| What she sees (`ui_label`) | Internal (`mood_label`) | Phase | Stored in `checkins.mood` |
|---|---|---|---|
| Thriving | Great | Anchor | `thriving` |
| Good | Good | Expand | `good` |
| Okay | Okay | Maintain | `okay` |
| **Struggling** | **Off** | Stabilize | `struggling` |
| **Overwhelmed** | **Struggling** | Contain | `overwhelmed` |

**`Struggling` means two different moods depending on which vocabulary you are in.** The indicator lists are keyed on `mood_label`, so "Struggling" in the file below is what she sees as **Overwhelmed**, and "Off" is what she sees as **Struggling**. `CheckInFlow.tsx:61` maps between them via `MOOD_TO_LABEL`, with a comment noting the two vocabularies are genuinely different.

Anything built on these taps must use `mood_label`, not the UI label.

---

## 1. Every indicator she can tap

Three steps, in order: **Mental** ("What's on your mind?"), **Physical**, **Emotional** ("What's in your heart?"). Each step shows only the five-ish options matching her mood. 73 total.

### Mental — `MENTAL_INDICATORS`

| Mood (`mood_label` / seen as) | id | Label | `regulation_type` |
|---|---|---|---|
| Great / Thriving | 1 | I feel clear and focused | Mental |
| | 2 | I'm in a creative flow | Mental |
| | 3 | I feel mentally sharp today | Mental |
| | 4 | I'm fully present | Mental |
| Good / Good | 5 | My mind feels fairly clear | Mental |
| | 6 | I can focus when I need to | Mental |
| | 7 | I'm thinking things through well | Mental |
| | 8 | I'm managing my thoughts | Mental |
| Okay / Okay | 9 | My mind is mostly clear | Mental |
| | 10 | Small worries in the background | Mental |
| | 11 | Lots to think about | Mental |
| | 12 | I'm a bit on autopilot | **Identity** |
| | 13 | Managing but stretched | Mental |
| Off / Struggling | 14 | Hard to concentrate | Mental |
| | 15 | I feel behind on everything | Mental |
| | 16 | Anxious thoughts keep coming | Mental |
| | 17 | I can't seem to slow my mind down | Mental |
| | 18 | Second-guessing everything | Mental |
| Struggling / Overwhelmed | 19 | Mind feels foggy | Mental |
| | 20 | I can't think clearly | Mental |
| | 21 | Overwhelmed by decisions | Mental |
| | 22 | I'm completely on autopilot | **Identity** |
| | 23 | I can't remember the last time I felt on top of things | Mental |

### Physical — `PHYSICAL_INDICATORS`

| Mood | id | Label |
|---|---|---|
| Great / Thriving | 30 | My body feels energized |
| | 31 | I slept really well |
| | 32 | I feel physically strong |
| | 33 | My body feels light and free |
| Good / Good | 34 | Energy is decent |
| | 35 | Sleep was okay |
| | 36 | Body feels pretty good |
| | 37 | I feel rested enough |
| Okay / Okay | 38 | Sleep was alright |
| | 39 | Body feels neutral |
| | 40 | Carrying some tension |
| | 41 | A bit tired but managing |
| | 42 | My body is holding a lot right now |
| Off / Struggling | 43 | Carrying a lot of tension |
| | 44 | Tired but still functioning |
| | 45 | Haven't slept enough |
| | 46 | Body feels heavy |
| | 47 | Headache or physical discomfort |
| Struggling / Overwhelmed | 48 | Running on empty |
| | 49 | Body is exhausted |
| | 50 | I haven't slept enough |
| | 51 | Physical tension everywhere |
| | 52 | I feel completely physically depleted |

All `regulation_type: Physical`.

### Emotional — `EMOTIONAL_INDICATORS`

| Mood | id | Label | `regulation_type` |
|---|---|---|---|
| Great / Thriving | 60 | Feeling genuinely joyful | Emotional |
| | 61 | I feel deeply connected | Emotional |
| | 62 | Feeling proud of myself | Emotional |
| | 63 | I feel at peace | Emotional |
| | 64 | Grateful and fully present | Emotional |
| Good / Good | 65 | Feeling content | Emotional |
| | 66 | Feeling hopeful | Emotional |
| | 67 | I have patience today | Emotional |
| | 68 | I feel connected to myself | Emotional |
| | 69 | Feeling emotionally steady | Emotional |
| Okay / Okay | 70 | Emotionally steady | Emotional |
| | 71 | Okay but a bit flat | Emotional |
| | 72 | Mild frustration in the background | Emotional |
| | 73 | I'm steady but not quite joyful | Emotional |
| | 74 | I feel a bit invisible today | **Relational** |
| Off / Struggling | 75 | Feeling reactive | Emotional |
| | 76 | I feel a bit disconnected | **Relational** |
| | 77 | Feeling unseen or unheard | **Relational** |
| | 78 | Carrying some sadness | Emotional |
| | 79 | Frustrated and not sure why | Emotional |
| Struggling / Overwhelmed | 80 | Emotionally depleted | Emotional |
| | 81 | I feel alone in this | **Relational** |
| | 82 | I feel disconnected from myself | **Identity** |
| | 83 | I'm overwhelmed and tearful | Emotional |
| | 84 | I feel like I'm failing | Emotional |

---

## 2. Proposed signal mapping — **suggestions only**

**Every row below is a proposal, not a finding.** Nothing in the code or data assigns these; I inferred them from wording alone. They should be reviewed before anything depends on them.

Confidence is marked where the label is ambiguous.

### Mental

| id | Label | Suggested signal | Note |
|---|---|---|---|
| 1–8 | *(Great and Good mental states)* | none | positive states |
| 9 | My mind is mostly clear | none | |
| 10 | Small worries in the background | mental load | *low confidence — could be none* |
| 11 | Lots to think about | mental load | |
| 12 | I'm a bit on autopilot | identity | |
| 13 | Managing but stretched | mental load | |
| 14 | Hard to concentrate | mental load | *could equally be sleep* |
| 15 | I feel behind on everything | mental load | |
| 16 | Anxious thoughts keep coming | none | *no signal in the list fits; closest is mental load, but this reads clinical* |
| 17 | I can't seem to slow my mind down | overstimulated | *or mental load* |
| 18 | Second-guessing everything | none | |
| 19 | Mind feels foggy | sleep | *fog is commonly sleep-driven, but this is inference* |
| 20 | I can't think clearly | mental load | *or sleep* |
| 21 | Overwhelmed by decisions | mental load | |
| 22 | I'm completely on autopilot | identity | |
| 23 | I can't remember the last time I felt on top of things | mental load | |

### Physical

| id | Label | Suggested signal | Note |
|---|---|---|---|
| 30, 32, 33 | *(energized, strong, light)* | none | |
| 31 | I slept really well | sleep | positive-valence |
| 34, 36, 37 | *(decent, pretty good, rested)* | none | |
| 35 | Sleep was okay | sleep | positive-valence |
| 38 | Sleep was alright | sleep | positive-valence |
| 39 | Body feels neutral | none | |
| 40 | Carrying some tension | body recovery | |
| 41 | A bit tired but managing | sleep | |
| 42 | My body is holding a lot right now | body recovery | |
| 43 | Carrying a lot of tension | body recovery | |
| 44 | Tired but still functioning | sleep | |
| 45 | Haven't slept enough | **sleep** | clearest in the set |
| 46 | Body feels heavy | body recovery | *or sleep* |
| 47 | Headache or physical discomfort | body recovery | *could be feeding pain, dehydration, or neither — genuinely ambiguous* |
| 48 | Running on empty | sleep | *or meals* |
| 49 | Body is exhausted | sleep | |
| 50 | I haven't slept enough | **sleep** | near-duplicate of 45 |
| 51 | Physical tension everywhere | body recovery | |
| 52 | I feel completely physically depleted | body recovery | *or meals* |

### Emotional

| id | Label | Suggested signal | Note |
|---|---|---|---|
| 60–69 | *(Great and Good emotional states)* | none | 61, 68 arguably positive-valence isolation |
| 70, 71, 72, 73 | *(steady, flat, mild frustration)* | none | |
| 74 | I feel a bit invisible today | isolation | *or household/partner* |
| 75 | Feeling reactive | overstimulated | *low confidence* |
| 76 | I feel a bit disconnected | isolation | *or identity* |
| 77 | Feeling unseen or unheard | isolation | *household/partner is just as likely — this is the one most worth asking her about* |
| 78 | Carrying some sadness | none | |
| 79 | Frustrated and not sure why | none | |
| 80 | Emotionally depleted | none | |
| 81 | I feel alone in this | **isolation** | clearest in the set |
| 82 | I feel disconnected from myself | **identity** | clearest in the set |
| 83 | I'm overwhelmed and tearful | none | |
| 84 | I feel like I'm failing | identity | *low confidence* |

### Signals with no indicator at all

Four of the nine have **nothing** pointing to them:

- **feeding pain** — no indicator mentions feeding, nursing, pumping or related pain
- **household/partner** — no indicator names a partner, chores or division of labour
- **meals** — no indicator mentions eating, hunger or food
- **overstimulated** — only reachable by inference (17, 75); the Airtable `Indicators` table has an explicit *"I'm overstimulated"* row, but that table is unused

If these signals matter, **new indicators are needed** — they cannot be derived from what she taps today.

---

## 3. How taps reach the server, and where a decision could run

### The request

`CheckInFlow.tsx:173` → `POST /api/care-kit`:

```
mood                 'overwhelmed' | 'struggling' | 'okay' | 'good' | 'thriving'
timeAvailable        her time window
selectedIndicators   string[] — every LABEL she tapped, all three steps, concatenated
emotionalIndicators  string[] — heart-step labels only, in tap order
regulationTypes      derived types, or [] when broadening on retry
excludedIds          rec_ids already shown this session
checkinId            null on a new check-in, the current one on "Something else"
userId
```

**Labels, not ids.** `toggleIndicator` (`:329`) stores the display string, so the server receives `"I haven't slept enough"`, not `50`. Any mapping must match on text, and will break if a label is reworded.

### What is already persisted

`app/api/care-kit/route.ts:200` upserts `selectedIndicators` into **`user_preference_profile.recent_indicators`** whenever the array is non-empty. That column already holds the raw labels from her most recent check-in — it is overwritten each time, so there is no history.

The `checkins` table stores `mood` and `time_available` but **not** the indicators.

### Where a suggestion decision could run

**`app/api/care-kit/route.ts`, after scoring and before the response** — around line 200, where `recent_indicators` is already being written. Everything needed is in scope:

- `mood`, `timeAvailable`, `selectedIndicators`, `emotionalIndicators` from the request
- `journal_profile` (`what_helps`, `recurring_triggers`) is already fetched at `:146`
- Supabase admin client for anything further

**`assessSafety` is not available there today.** It is imported in `app/api/glimmer/route.ts` but not in the care-kit route, and the care-kit request carries no free text to assess — the indicators are fixed labels she tapped, not words she wrote.

So a safety-aware decision at care-kit time has two options:

1. **Assess stored text**, not the request: read her recent `journal_entries.content` and run `assessSafety` server-side. Nothing does this today; all four current call sites run client-side on text she just typed.
2. **Assess the request**, which means sending free text that the care-kit flow does not currently collect.

Either way the response would carry the suggestion alongside `recommendations`, and `CheckInFlow` would render it — the component already receives and renders `header`, `people` and `showedUp` from the same response, so the pattern exists.

---

## 4. `Support Library` — `active` or `retired`?

**Recommendation: `active` checkbox, probe pattern.** The opposite of what was right for Recommendations.

The deciding requirement is yours: *new clinical rows must stay hidden until reviewed.* That is a **default-hidden** requirement, and only `active` gives it.

| | `active` (probe) | `retired` |
|---|---|---|
| A brand-new row is | **hidden** until ticked | **live immediately** |
| Protects unreviewed clinical content | **yes** | no |
| Needs the `records.some(...)` probe | yes | no |
| Backfill when the column is added | tick every existing row | none |

`retired` was correct for Recommendations because all 66 rows were already reviewed and live, so "absent means live" matched reality and avoided the probe. For Support Library the reality is the reverse: a row is unsafe until a human says otherwise, so absent must mean hidden.

Use the exact pattern from `getRestCardSquares` (`lib/airtable.ts:164`) and `getCareKitLines` (`:270`):

```ts
const columnExists = records.some(r => r.fields.active !== undefined)
// ...
active: columnExists ? r.fields.active === true : true
```

### One warning that matters more here than elsewhere

**The probe has a fail-open hole, and for clinical content that is the dangerous direction.**

If the column exists in Airtable but *no row is ticked*, Airtable omits the field from every row, `columnExists` is `false`, and **every row is treated as active** — including unreviewed ones. The pattern cannot tell "nobody has been approved yet" from "there is no approval column".

That is survivable for Rest Card squares and care kit lines. It is not for clinical rows. Two options:

- **Tick `active` on at least one row immediately**, before adding any clinical content, so `columnExists` can never be false. Fragile — it depends on a human never unticking the last one.
- **Drop the probe for this table** and treat absent as hidden outright: `active: r.fields.active === true`. No ambiguity, fails closed, and the cost is that the column must exist before any row is usable. For a table where the hidden default is a safety requirement, **this is what I would do.**

Also worth planning for: the token **cannot create the table, its columns or its select options**. Those are manual steps before any of this can be read.
