# Session recap — 3 December 2026

## The thing that changed today

The north star got written down, and with it the **MPE test**: every feature and
every recommendation must lower a **M**ental, **P**hysical or **E**motional
barrier, take something off her plate, and see her as a woman and not only as a
mom. All three, or it does not ship.

Then it immediately earned its keep. MPE is already the app's architecture —
the check-in's three screens are Mind, Body, Heart, and all ten signals map onto
the three barriers with nothing left over:

| Barrier | Signals |
|---|---|
| Mental | mental load · overstimulated · household/partner |
| Physical | sleep · body tension · body recovery · feeding pain · meals |
| Emotional | isolation · identity |

**She already tells Kindrest which barrier is in her way, three times, every
check-in. The engine collects it and throws it away.** The care kit scores on
regulation phase and capacity and never sees the signal. That is the whole gap,
and it is next session's work.

The test also killed two things on the spot: the subscription holder (it gives
her something to maintain) and the Herstory artifacts list (lowers no barrier).

---

## What we did

### Support Library — 2 live to 14 live

| | |
|---|---|
| **SunnyBay restored** | Lost to a failed write the night before. `body tension` had six taps and no answer at all without it. |
| **Subscription warning removed** | Skylight's card copy was warning her off a renewal. Kindrest does not tell a mom to cancel things that make her life easier. The renewal facts moved to library Notes, which no mother ever sees. Swept all 20 rows; it was the only one. |
| **7 free rows activated** | PSI, Welcome Mama, Motherkind, Sensational Moms, Meal Train, Maple, Give InKind. |
| **Paid rows signed off by the founder** | Loop Engage 2, Mocha Moms, Peanut, Skylight, SunnyBay. |
| **Still off** | La Leche League, M.other, Mom's Guide, Postpartum doula, Fair Play Deck, The MomCo. |

Nothing had been lost, which was the real answer to "where did the identity
content go" — four free identity rows existed the whole time with `active`
unticked. The tap map reads `active === true`, so written-but-off looks
identical to missing.

### The stability analysis, and what it actually found

Every signal that has taps now has a live answer. That looked like coverage. It
is not — **the gap is the hard-day filter.** Hard day = Overwhelmed or
Struggling, and on those days only rows ticked `Hard day OK` can appear.

| Signal | Taps | Hard-day taps | Live on a hard day |
|---|---|---|---|
| overstimulated | 3 | 3 | **0 — can never fire at all** |
| identity | 4 | 3 | **0** |
| body tension | 6 | 3 | **0** |
| isolation | 5 | 4 | 1, stage-gated (PSI) |
| mental load | 10 | 8 | 2 |
| sleep | 4 | 4 | 2 |
| meals | 2 | 2 | 2 |
| household/partner | 1 | 1 | 1 |

All three `overstimulated` taps are Struggling, so every one of them is a hard
day, and neither live answer is hard-day OK. **Two rows live and the signal is
unreachable.** `identity` is silent on exactly the days the mom in the north star
needs it most.

`feeding pain` and `body recovery` are not gaps — they have **zero taps**. She
cannot say either one, so their library rows could never fire. Correctly off.

**The conclusion that sets next session's work:** three of the four gaps want a
free, hard-day-safe thing that is not a product. That is the care kit's job, not
the library's. Adding products there would be filling a hole with the wrong
material.

### Decisions taken

1. **The village card stays exactly as written** — *"Ask {name}. This is what
   your village is for."* Signed off.
2. **Overstimulated routes into care kit scoring**, not a library row.
3. **Body tension gets free yoga / release video rows**, hard-day OK. Needs her
   links and her copy.
4. **"We hear you, mama"** — where a signal has no hard-day answer, acknowledge
   her instead of returning null. Needs her words and a scope decision.

### Code and docs

- Tap 40 *"Carrying some tension"* → `body tension`. It meant nothing to the
  engine while tap 42 *"My shoulders are tight"* — same screen, same mood, same
  thing — was mapped. 35 of 71 taps now carry a signal.
- Clinician review now names the two deliberately unmapped taps — *"Anxious
  thoughts keep coming"* and *"Carrying some sadness"* — says plainly that we are
  not confident silence is right, and asks Dr. Williams to settle it.
- `docs/support-plan.md` holds every decision, the parked work and the ordering.
- **11 commits on `main`, none pushed.** Push needs a GitHub token.

---

# Next session

## The deliverable

> **A mother taps `overstimulated` and her care kit changes because of it.**
>
> Specifically: one of "I can't seem to slow my mind down", "I'm touched out" or
> "Feeling reactive", on a Struggling day, returns a care kit whose top
> recommendation is a short, no-equipment sensory regulation item — chosen
> *because she tapped that*, not because it scored well on capacity.
>
> Proven by a passing test and by one real check-in on a deployed build.

That is the whole session. Not all eight signals — **one**, end to end, proving
the routing works. It is the first time Kindrest will have used what she said to
decide what she gets.

### Why this one first

`overstimulated` is the cleanest proof available: the signal is currently
**completely unreachable**, so there is no behaviour to regress, and the fix
needs no new content — the regulation recs already exist in the care kit.

### The steps

1. Read how the care kit scores today — `app/api/care-kit/route.ts`, regulation
   phase, regulation type, capacity
2. Pass the tapped signals into the scorer. They are already computed for the
   support card (`signalsFromLabels()`), so they are available and unused
3. Boost sensory / physical regulation recs at capacity 1 when `overstimulated`
   is present
4. Tests, in the same style as `lib/support-policy.test.ts` — the scoring
   decision must be testable without Next
5. Have the support card return null for `overstimulated` so the app stops
   pretending to have an answer there
6. Deploy, run one real check-in, confirm it with the founder

### Then, in order

7. **Signal-specific journal prompts** — half a day, path already written up in
   `docs/support-plan.md`. The card hears her, decides she should write, then
   hands her a random starter. This closes that door.
8. Remaining signals into scoring, once overstimulated proves the pattern

## Needs the founder, and nothing moves without it

| | |
|---|---|
| **Push 11 commits** | Needs a GitHub token. Nothing from this reset is live in the code yet — the Airtable activations are live, the code is not. |
| **Send the Dr. Williams review** | Agreed to do it as a **.docx**. Held deliberately until after the scoring change, because that change alters what a mom sees for `overstimulated` and `identity`, and handing her a document that is stale by morning wastes her time. |
| **Yoga / release video links** | For the body tension rows, plus a `Why it helps` line each. |
| **The acknowledgement words** | For "we hear you, mama", and whether it is `isolation` only or every signal with no hard-day answer. |
| **Skylight partnership** | Is this a long-term play with a member discount code, or just a library row? |

## Held on purpose

- **Tech guide update** — after the scoring change, same reason as the clinician
  doc
- **The acknowledgement card** — it is the first card that offers her nothing. If
  the words land as a brush-off it is worse than the silence it replaces, so it
  sits behind two things that actually give her something
- **`body tension` is the one signal still resolving to nothing on hard days**
  until the video rows exist

## Dead, and staying dead

- **Subscription holder with renewal reminders.** Fails the test outright —
  something she fills in, maintains and remembers. Kindrest also cannot tell
  whether she subscribed, and there is no push or email channel to remind her
  through.
- **Artifacts list in Herstory.** Lowers no barrier.
