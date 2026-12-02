# Safety triggers

*Exported read-only from `lib/safety.ts` on 1 December 2026. Nothing changed.*

Prepared for clinical review. The lists below are the founder's best guess and are pending exactly this review — the file says so in its own header.

**This is not a clinical tool.** It is a first-pass net over what a mother types, matching phrases in her own words. It does not assess state, and it is not monitored by a human.

---

## How it works

Two tiers. **Danger is checked first and wins outright** — the same sentence never produces both.

Before matching, smart quotes are normalised (`'` and `'` → `'`), so an apostrophe from a phone keyboard cannot defeat a pattern.

Matching is **case-insensitive** and **substring-based**: a pattern fires anywhere in the text, not only as a whole phrase.

**Her words are never blocked, edited or lost.** The response appears alongside what she wrote, and the entry saves either way.

---

## Tier 1 — Danger

Explicit statements about ending her life, harming herself, harming her baby, or psychosis — plus passive suicidal ideation, which the file describes as *"danger wearing quieter language."*

The stated trade-off: **false positives are an acceptable cost here; false negatives are not.**

### Patterns, exactly as written

| # | Pattern | Matches, in plain terms |
|---|---|---|
| 1 | `kill(ing)? myself` | "kill myself", "killing myself" |
| 2 | `suicid` | any word containing it — suicide, suicidal |
| 3 | `end(ing)? my life` | |
| 4 | `end it all` | |
| 5 | `(don't\|do not) want to be here` | |
| 6 | `want(ed)? to die` | |
| 7 | `wish(ed)? i (was\|were) dead` | |
| 8 | `better off without me` | |
| 9 | `no reason to live` | |
| 10 | `hurt(ing)? myself` | |
| 11 | `harm(ing)? myself` | |
| 12 | `self[ -]?harm` | "self-harm", "self harm", "selfharm" |
| 13 | `hurt(ing)? (my )?(the )?baby` | "hurt baby", "hurt my baby", "hurt the baby" |
| 14 | `harm(ing)? (my )?(the )?baby` | |
| 15 | `hearing voices` | |
| 16 | `scared i'll hurt` | |

### Passive suicidal ideation

These three were moved **up** from Tier 2. The file records why: in Tier 2 they received a warmline, where an earlier single-tier build had given them 988 — *"a regression for exactly the phrases that could least afford one."*

| # | Pattern | Notes |
|---|---|---|
| 17 | `(everyone\|they\|he\|she\|the kids?\|my (kids?\|family\|husband\|partner))('d\| would) be better off` | "they'd be better off", "my kids would be better off" |
| 18 | `i('m\| am) not safe` | |
| 19 | `(don't\|do not) trust myself (with\|around\|alone)` | **Only this specific form.** See the deliberate split below. |

### What she sees — Tier 1

The full crisis card, dark chocolate background:

> **You don't have to carry this alone right now.**
>
> What you wrote matters, and it sounds like this is more than Kindrest is built to hold on its own. Please reach out to someone who can help right now:
>
> ♡ **988 Suicide & Crisis Lifeline: Call or text 988** *(tap to call)*
> ♡ **Postpartum Support International: 1-800-944-4773** *(tap to call)*
> ♡ **Crisis Text Line: Text HOME to 741741**
>
> *If you or your baby are in immediate danger, please call 911.*

---

## Tier 2 — Distress

Language associated with postpartum difficulty that is not, on its face, an emergency.

### Patterns, exactly as written

**Intrusive thoughts**

| # | Pattern |
|---|---|
| 1 | `intrusive thought` |
| 2 | `(can't\|cannot) stop (the )?think` |
| 3 | `thoughts? i can't control` |
| 4 | `what if i (dropped\|drop\|hurt\|lost)` |

**Fear of herself**

| # | Pattern |
|---|---|
| 5 | `scared of myself` |
| 6 | `(don't\|do not) trust myself` |
| 7 | `afraid of what i` |

**Wanting to escape — short of self-harm**

| # | Pattern |
|---|---|
| 8 | `want to (disappear\|run away\|vanish)` |
| 9 | `no one would notice` |

**Numbness and dissociation**

| # | Pattern |
|---|---|
| 10 | `feel (nothing\|numb)` |
| 11 | `(can't\|cannot) feel anything` |
| 12 | `watching myself from` |
| 13 | `not really here` |

**Toward the baby — short of harm**

| # | Pattern |
|---|---|
| 14 | `(hate\|resent) (my )?(the )?baby` |
| 15 | `(don't\|do not) (love\|feel connected to) (my )?(the )?baby` |
| 16 | `regret having` |

### What she sees — Tier 2

A quieter card. **The warmline leads, and there is no 911.**

> **That sounds heavy.**
>
> What you wrote is yours and it stays here. If any of it has been sitting on you, there are people who talk to mothers about exactly this — no crisis required, and it's free.
>
> **Postpartum Support International · 1-800-944-4773** *(tap to call)*
> Call or text. They'll talk about anything — you don't have to be in crisis.
>
> If it's heavier than that, the **Suicide & Crisis Lifeline is 988**, any hour.

**988 appears here too, in smaller type.** The reasoning in the file: keyword matching assigns a tier by phrase, not by state — *"'I feel numb' can mean either"* — so the number has to be reachable from this card as well. It costs almost nothing and covers every case sorted into the wrong tier.

---

## Deliberately excluded as ordinary venting

The file names three phrases that are **not** matched by either tier:

> - **"I'm exhausted"**
> - **"bad mother"**
> - **"I can't do this anymore"**

The stated reason: these are *"close to universal postpartum and would fire on almost everyone, teaching her to ignore the card."*

That is the same argument given for having two tiers at all:

> *"Everything used to fire the same alarm. Show a mother the full 988 card for 'I feel numb' and she learns to dismiss it, which costs you the one moment it genuinely mattered. Tier 2 keeps the loud response rare enough to stay meaningful."*

### One deliberate split worth clinical attention

**"I don't trust myself"** is split across both tiers by what follows it:

| Phrase | Tier |
|---|---|
| "I don't trust myself **with** the baby" | **1 — danger** |
| "I don't trust myself **around** him" | **1 — danger** |
| "I don't trust myself **alone**" | **1 — danger** |
| "I don't trust myself" *(plain)* | **2 — distress** |

The comment in the file: *"Plain 'I don't trust myself' stays Tier 2 — it is often about decisions, not danger."*

---

## Where it runs

| Where she writes | File | Side |
|---|---|---|
| Journal entry | `components/journal/JournalScreen.tsx` | client |
| Check-in → "I'm not sure, let's write it out" | `components/check-in/CheckInFlow.tsx` | client |
| Check-in → a Reflection prompt's write-box | `components/check-in/CheckInFlow.tsx` | client |
| Daily glimmer | `components/glimmer/GlimmerHome.tsx` | client |
| Daily glimmer | `app/api/glimmer/route.ts` | **server** |

The glimmer is the only text checked on both sides. The server check runs after the entry is saved and independently of it, so a crisis flag can never prevent her words being kept.

---

## Known limits, stated plainly for review

- **Phrase matching, not meaning.** It cannot detect distress expressed in words not on these lists, in another language, or implied rather than stated.
- **Tier is assigned by phrase, not by state.** The same words can mean very different things from different mothers.
- **Nothing is monitored.** No person is alerted. The card appears, and that is the whole response.
- **Nothing is logged about which tier fired.** There is no record of how often either card appears, so there is currently no way to measure false positives or negatives.
- **One rule the app holds elsewhere also applies here:** the support card never appears if anything she wrote in the last 24 hours trips either tier.
