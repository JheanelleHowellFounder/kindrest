# The plan, revised — 1 December 2026

Supersedes the earlier sequencing. Written down because it changed for a
reason, and the reason matters more than the steps.

---

## What changed, and why

The support card was going to be the thing that heard her. That was wrong.

**The care kit should hear her, because it already has the better content.** 63
recommendations, her own people's names, free, instant, already written. The
support card has 17 rows that mostly point outside the app.

The proof was sleep. A mother taps *"Haven't slept enough"* and the right
answer is not a product — it is **#26 "Ask for help with one task"** with
*"Maya or Tasha might be good for this"* underneath it. Both halves already
exist: `peopleLines()` in `app/api/care-kit/route.ts:330` injects her circle's
names onto any Connection rec, rotating so it never fixates on one person.

**The gap is routing, not capability.** The care kit scores on regulation
phase, regulation type and capacity. It never sees the signals. So a tap that
says something specific reaches the right rec only by luck.

---

## The order

### 1. The tap-map viewer — first, and blocking

The mapping lives in `lib/mock-data.ts`, 71 rows of TypeScript with the signal
at the end of each line. The founder cannot read it, which means every mapping
decision so far has been approved unseen. `docs/work-b-taps.md` was written by
hand on 1 December and was stale within a day.

A generated view, regenerated from the source, so it cannot drift:

- `docs/tap-map.md` — every tap by signal, with mood and screen, and what each
  signal currently resolves to
- `docs/tap-map.csv` — the same, paste-able into Airtable or Notion to mark up

Nothing else should go before this.

### 2. Signals into care kit scoring

The one engine that hears her. A tapped signal boosts the recommendations that
answer it:

| Signal | Should reach |
|---|---|
| sleep | #26 Ask for help with one task, with her people's names |
| mental load | #43 Get one thing out of your head and onto paper |
| isolation | the Connection recs, with her people's names |
| body tension | the physical release recs |

A scoring change, not a new system. It makes the care kit specific to what she
just said, which is the thing it has never done.

### 3. The support card shrinks

Once the kit answers properly, the card should only carry what Kindrest
genuinely cannot do itself: a product, a group, a provider. It already returns
null most check-ins; after step 2 it should return null more often and be
better when it doesn't.

**Dropped from the plan:** the "Your Journal" support row. Once the kit routes
`mental load` to #43, a card saying the same thing is the app repeating itself.

### 4. Asks — the real pillar-three build

Sleep, household/partner and the brain-dump idea all point at the same missing
thing: she cannot ask her village for anything. The Village is receive-only —
a share link and a list of notes. Until that changes, any card telling her to
reach out is half a promise.

---

## Two corrections worth keeping

**It is a join, not RAG.** The signals, recs, people, Rest Card themes and
Airtable tables are already structured. They need connecting, not retrieving
and summarising. Ordinary deterministic code, testable, and incapable of
inventing a sentence — which matters in a product where the founder writes
every word a mother reads.

**It is memory, not a second brain.** A second brain is a system she
maintains, and a mother who cannot finish a thought will not maintain one.
Kindrest already knows her stage, her people, her moods, what she marked done,
which squares she ticked, what she wrote — and she filled none of it in as
homework. It accumulated from use.

> Kindrest remembers, so she does not have to hold it all.

---

## Parked, with a recommendation — 3 December 2026

### Signal-specific journal prompts

**The gap.** The support card hears her, decides she should write, and then
sends her to a journal that picks a starter at random. The listening stops at
the door. A mother who tapped *"I feel behind on everything"* gets a blank box
and an unrelated prompt.

**The simplest path. Half a day. No schema change, no new UI, no Airtable work.**

1. Add an optional `signal` to the prompts in `lib/journal-prompts.ts` — about
   6 of the 17 clearly answer `mental load`, `identity` or `isolation`
2. The support decision appends it to the link: `/journal?prompt=p4`. It already
   knows the signal, so it already knows which prompt
3. `JournalScreen` reads the param and seeds the chosen starter instead of
   shuffling. The "chosen prompt as heading" render path already exists — it was
   built for Use this / Another

**Why it passes the MPE test.** Lowers a Mental barrier (a specific prompt is
less work than a blank page). Takes something off her plate (she does not have
to decide what to write about — the exact decision fatigue the check-in just
told us about). Sees her (*"you said you feel behind on everything, start
here"* is the app answering what she actually said).

**The one open decision.** Whether the prompt is the heading on the journal page
only, or whether the support card previews it. The preview is better — she sees
what she would be writing about before committing — but the card's copy then
varies by prompt, which is more founder-written words.

### Not parked — dead

**Subscription holder with renewal reminders.** Fails test 2 outright: it is
something she has to fill in, maintain and remember. Kindrest also cannot detect
whether she subscribed, and there is no push or email channel to remind her
through. Rocket Money does this well. Not ours.

**Artifacts list in Herstory.** Lowers no barrier. Half a day and worth
neither the time nor the surface area while the care kit still cannot hear her.

---

## Decisions — 3 December 2026

Taken after the stability analysis. The analysis itself is the argument for
doing signals → care kit scoring next: three of the four gaps want a free,
hard-day-safe thing that is not a product, which is the care kit's job.

**Hard day = Overwhelmed or Struggling** (`HARD_DAY_MOODS`, `lib/support-policy.ts`).
Only rows ticked `Hard day OK` can appear on those days. That filter, not signal
coverage, is where the gaps are:

| Signal | Taps | Hard-day taps | Live on a hard day |
|---|---|---|---|
| overstimulated | 3 | 3 | **0 — the signal can never fire** |
| identity | 4 | 3 | **0** |
| body tension | 6 | 3 | **0** |
| isolation | 5 | 4 | 1, and it is stage-gated (PSI) |

### 1. The village card stays as written

> **Ask your village** / Ask {name}. This is what your village is for.

Signed off 3 December. Fires on `sleep`, hard-day OK, `{name}` rotates from her
support circle. No change.

### 2. "We hear you, mama" — an acknowledgement where we have nothing

**The problem.** A mother taps *"I feel alone in this"* on an Overwhelmed day and
the engine returns null. She said the hardest thing and the app said nothing
back. Silence is the safe default against a bad suggestion, but it is not
neutral.

**The idea.** Where a signal has no hard-day answer, show an acknowledgement
instead of nothing: we hear her, this is something we are building. No link, no
action, no product.

**Effort: small.** The decision layer already knows it found nothing — it returns
null at a single point. This is a different return value, not new plumbing.

**Two open decisions, both the founder's:**
- **The words.** Must be hers. An acknowledgement that sounds generated is worse
  than silence. See [[feedback-founder-writes-copy]].
- **The scope.** Only `isolation`, or every signal with no hard-day answer? Every
  signal risks a mother seeing the same non-answer repeatedly, which teaches her
  the card means nothing — the same argument that produced the soft no.

**Open risk worth naming:** this is the first card that offers her nothing. If it
reads as a brush-off it is worse than the silence it replaces.

### 3. Overstimulated → the care kit, not the library

**No product belongs here.** All three taps are Struggling, so every one is a
hard day, and on a hard day a purchase is a task. The honest answer is something
free she can do in ninety seconds with what is already in the house — which is
what the care kit already holds.

**The simple version is the scoring change, scoped to one signal:**

1. `overstimulated` boosts care kit recs that are sensory or physical regulation
   at capacity level 1 — the short, no-equipment, no-decision ones
2. The support card returns null for `overstimulated` and stops pretending to
   have an answer
3. Loop Engage 2 and Sensational Moms stay live for Okay days only, which is
   already how the hard-day filter treats them

Nothing new is built. One signal routed into scoring that already exists. It is
the first slice of step 2 below and the cheapest way to prove the approach.

### 4. Body tension → free yoga and release videos

Agreed: add free YouTube yoga / tension-release rows, ticked **hard-day OK**,
so the signal's six taps have a free answer on a bad day. SunnyBay stays for
Okay days.

**Needs from the founder:** the links she actually wants (short, postpartum-safe,
no sign-up), and the `Why it helps` line for each. Candidates should be
clinician-checkable — anything postpartum-specific goes in the review.

### Ordering from here

1. **Signals → care kit scoring** — next build, starting with `overstimulated`
2. Signal-specific journal prompts (parked above, half a day)
3. The acknowledgement card, once the words exist
4. Body tension video rows, once the links exist
