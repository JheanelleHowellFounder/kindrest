# Kindrest — clinician review

## Offering a mother outside support, based on what she tells us

Prepared for Dr. Williams · 3 December 2026

Companion document: **`safety-triggers.md`**, which lists every phrase that triggers a crisis or distress response.

---

## The questions we are asking you

1. **Is this an ethical and safe way to put resources in front of a mother who has just told us she is struggling?**
2. **Does it support her wellbeing, or does it risk adding to the load?**
3. Where would you draw a line we have not drawn?

We would rather hear that something here is wrong now than find out from a mother later. Nothing described below has been released; it is running on a test build only.

---

## What Kindrest does today

A mother checks in. She picks how she is feeling, then taps what is true for her across three screens — her mind, her body, her heart — and says how much time she has. She gets back a **care kit**: two or three small things she can do herself, written by the founder, drawn from a library of 63.

Everything in that library is something **she** does. Breathe. Step outside. Write one thing down. Nothing in Kindrest has ever reduced her load; it has only ever offered her another small action.

## What is new

When her taps point clearly at a specific need, the app may offer **one** piece of outside support alongside the care kit. A free online support group. A meal-train page. A book. A heat wrap.

It looks like this:

> **A little support, if you want it**
> **Ask your village**
> Ask Nik. This is what your village is for.
> `[ Take a look ]  [ Not for me ]`

It is styled deliberately quieter than the care kit — no colour, no emphasis — so it reads as an offer rather than an instruction.

---

## How it decides

### 1. Taps carry meaning

Each check-in option is mapped to one **signal** — what she is actually saying:

> overstimulated · sleep · body tension · body recovery · feeding pain · mental load · household/partner · meals · isolation · identity

For example:

| She taps | Signal |
|---|---|
| "Haven't slept enough" | sleep |
| "I feel alone in this" | isolation |
| "I'm touched out" | overstimulated |
| "I'm carrying it all on my own" | household/partner |
| "I feel disconnected from myself" | identity |

**35 of 71 options carry a signal.** The rest are mostly positive states, where there is nothing to offer and nothing wrong with that.

The full map is in `tap-map.md`, generated from the source so it cannot drift from what the app actually does. **We would welcome your view on whether any tap is mapped to the wrong thing** — particularly the ones that look physical but point somewhere else.

### 2. Most of the time, nothing is offered

This matters more than the matching. The card is deliberately rare:

| Rule | |
|---|---|
| **Once a day** | She sees at most one, ever, per day |
| **Never after "Not for me"** | A dismissal is permanent |
| **Cooldown by what she did** | Opened it → 14 days. Shown and ignored → 5 days |
| **A soft no** | Shown three times and never opened → it stops for good. She should not have to keep saying no |
| **Hard days** | Overwhelmed or Struggling sees only supports marked safe for a hard day |
| **Stage** | Must match where she is, or apply to everyone |
| **No signal, no card** | If her taps don't point anywhere specific, nothing appears |

### 3. Safety overrides everything

**No support card appears if anything she has written in the last 24 hours trips the safety check, at either tier** — crisis or distress — **or if today's reflection was marked heavy.**

A mother in distress is not someone to hand a shopping link to. This cannot be switched off, including by the internal testing flag that bypasses every other rule.

### 4. Priority when she taps several things

Connection first, then the things that keep a body going, then the things she carries, then the slower work of identity:

> isolation · meals · mental load · overstimulated · body tension · household/partner · identity · sleep · body recovery · feeding pain

Within a signal, free comes before paid.

**Sleep and body recovery sit near the end deliberately** — almost nothing purchasable fixes either, so offering something for them risks reading as a product pitch rather than help.

---

## Decisions we made that you may want to challenge

**We removed a suggestion that was technically correct.** A mother tapping "Lots to think about" was being offered a meal-train page, because the app had tagged meals as also reducing mental load. True on paper. But it answers *"I have no food"*, not *"my head is full"*, and a mother reads that and concludes the app was not listening. Mental load now points at her own journal instead.

**We name a real person.** For sleep, the card reads *"Ask Nik. This is what your village is for"* — a name she gave us herself when she set up her support circle, rotating so it does not fix on one person.

**We deliberately do not choose that person by relationship.** When we tried, it picked the husband four times out of five, which could land badly for a mother whose partner is part of what is heavy.

**This is the decision we are least sure about.** Naming someone out loud is the most personal thing the app has ever said. It could land as warmth, or as presumption about a relationship we know nothing about.

**We left two taps deliberately unmapped, and we are not confident about it.** Two of
the options a mother can tap carry no signal at all, which means no support card can
ever appear for them:

| id | She taps | On the | When she's feeling |
|---|---|---|---|
| 16 | Anxious thoughts keep coming | Mind | Struggling |
| 78 | Carrying some sadness | Heart | Struggling |

Both are plainly meaningful. Both are also the two where handing a mother a
recommendation felt most likely to land badly — anxiety and sadness are not things a
heat wrap or a podcast answers, and a product suggestion in reply to either could read
as the app missing the point entirely.

So today she can say both and the app offers nothing. **We do not know whether that is
appropriate restraint or a mother telling us something and being met with silence.**
Neither tap trips the safety check, so nothing else responds to them either.

**We point her back into the app, not only outward.** Where the honest answer is "write it down" or "ask someone", the card says so and links to her own journal or her own village rather than inventing a product.

---

## What we are not doing

- **No clinical or medical suggestions.** No therapists, no lactation consultants, no supplements, nothing making a health claim. Anything near that is held back pending your review.
- **No screening, no diagnosis, no scoring.** The app never tells her what she is.
- **Nothing is monitored.** No person is alerted by any of this.
- **No numbers about how she feels.** A standing rule from an earlier build: never show a mother a figure that claims to know her state.
- **Nothing she writes is sent anywhere** to decide this. The matching uses only the buttons she tapped.

---

## Honest limitations

**The safety check is phrase matching, not understanding.** It cannot detect distress expressed in words not on the list, or implied rather than stated. If it misses, the support card is not suppressed.

**We do not log which safety tier fired**, so we currently have no way to measure false positives or negatives. We think this should change and would value your view on what would be useful to capture without compromising her privacy.

**Affiliate links.** Some items may earn Kindrest a small commission, disclosed at the top of the card. Commission never affects ordering — items rotate by date within a matched signal, so it structurally cannot. We do not plan to take commission on anything health-adjacent.

**The library is small.** Several signals have one option behind them, which is why the cooldown matters.

**Tone is written by the founder, not generated.** Every word a mother reads is hand-written. Two lines currently in testing are drafts and marked as such.

---

## The specific things we would value your view on

1. **Is offering anything — even free, even gentle — to a mother who has just said she is overwhelmed appropriate?** We have restricted hard days to a short list, but the principle is yours to judge.
2. **Naming a person from her support circle.** Warm, or presumptuous?
3. **The soft no** — stopping after three ignored showings. Is three right, or is silence kinder sooner?
4. **The sleep signal.** The honest answer to exhaustion is help from a person, and we cannot currently let her ask for it inside the app. Is pointing her at her village without that mechanism a half-promise we should not make?
5. **Anything in the tap map that is clinically wrong.**
6. **The two unmapped taps — "Anxious thoughts keep coming" and "Carrying some sadness."** Is offering nothing the right response, or is silence its own harm? If something should be offered, what kind of thing?
7. **What we should be logging** to know whether this helps or harms.

---

*Kindrest is a tool, not a therapist. The app says so on the check-in screen, and we would rather be told we have drawn that line in the wrong place than assume we have it right.*
