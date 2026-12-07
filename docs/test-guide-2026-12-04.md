# Test guide v2 — signals, the care kit, and the support card

Replaces `test-guide-2026-12-03.md`. That version was wrong in three ways and
your run on 3 December failed on my errors, not the app's. What changed is
listed at the bottom so you can see what I got wrong.

Build: `https://kindrest-git-support-reset-jheanellehowellfounders-projects.vercel.app`

---

## Before you start

1. **Sign in**, then **hard refresh** (`Cmd+Shift+R`).
2. Open **`/check-in?supportTest=1`** once. You will see a **TEST MODE** strip
   across the top of every screen of the flow — not just on the support card.
   If that strip is not there, the flag is not on and nothing below will work.
   The flag now survives in-app navigation, so you only need the URL once per
   browser tab. `?supportTest=0` turns it off, as does closing the tab.
3. **Pick "10 minutes" for time available on every row.** This is new and it
   matters: at 2 minutes the app only offers Level 1 recommendations, which
   filters out about half of what the rows below are testing.
4. Tap **only** the indicator listed, so one signal is being tested at a time.
5. Hard days (Struggling, Overwhelmed) give **2** care kit cards. Okay, Good
   and Thriving give **3**.

## Read this before you judge a care kit answer

The engine deliberately **down-ranks anything it showed you recently.** Running
twenty check-ins back to back is the exact condition that triggers it, so the
same tap will give you a *different* card the second and third time. That is
the novelty rule working, not a failure.

So the care kit column below names **the kind of card** that should come back,
not a specific title. If the kind is right, the row passes. If you want to see
the specific card, do that row first thing on a fresh day.

---

## The table

> **Run the flag-off tests first, before anything with `supportTest=1`.**
> A `shown` row is recorded even in test mode, and the once-a-day rule reads
> every `shown` row for the day regardless of the flag. So a morning of
> test-mode runs makes tests 20, 21 and 22 untestable until midnight — the
> same way the safety test used to black out everything after it.

| # | Mood | Tap only this | Expect: care kit includes | Expect: support card | Pass? | What you actually saw |
|---|---|---|---|---|---|---|
| 1 | Struggling | I'm touched out | a **Sensory** or **Environment Reset** card — lowering noise, light, or input | **Loop Engage 2.** Was "no card": `overstimulated` used to be excluded outright, which hid two reviewed rows on every day. Her call — the kit's "Lower the noise" and earplugs are complementary — plus her Hard day OK tick on Loop | | |
| 2 | Overwhelmed | I feel disconnected from myself | an **Identity** or **Reflection** card | **Your Journal: who you are** — it appears. It no longer stands down (see the note) | | |
| 3 | Overwhelmed | I'm completely on autopilot | an **Identity** or **Reflection** card | same as row 2 | | |
| 4 | Struggling | I feel behind on everything | a **Mental** or **Practical Support** card | **Your Journal** — "Get it out of your head and onto paper." It appears | | |
| 5 | Overwhelmed | I feel alone in this | a **Relational** or **Connection** card | **No card.** PSI is the only `isolation` row ticked Hard day OK, and it is gated to pregnant/newborn/infant/toddler. Your profile says `school_age`, so silence is the correct answer, not a bug | | |
| 6 | Overwhelmed | I haven't slept enough | a **Rest** card | **Ask your village** — must name a real person from your circle | | |
| 7 | Struggling | I'm tight and sore all over | a **Physical** or **Movement** card | **SunnyBay neck and shoulder wrap** | | |
| 8 | Struggling | Headache or physical discomfort | a **Physical** or **Movement** card | **SunnyBay neck and shoulder wrap** | | |
| 9 | Overwhelmed | I can feel the stress in my body | a **Physical** or **Rest** card | **SunnyBay neck and shoulder wrap** | | |
| 10 | Overwhelmed | I haven't eaten much today | anything — `meals` is not routed, by decision | **Give InKind** or **Meal Train** | | |
| 11 | Okay | Lots to think about | a **Mental** card | **Your Journal** — in-app now sorts ahead of off-app, so this comes before Maple. Maple surfaces while the journal is cooling | | |
| 12 | Okay | I'm a bit on autopilot | an **Identity** or **Reflection** card | **Your Journal: who you are** — in-app ahead of off-app. Motherkind surfaces while the journal is cooling | | |
| 13 | Okay | My shoulders are tight | a **Physical** or **Movement** card | **SunnyBay neck and shoulder wrap** | | |
| 13b | Okay | I'm the default for everything | a **Mental** or **Practical Support** card | **Maple.** Her new tap, and the only Okay-day route to `household/partner` — Give InKind no longer carries that signal | | |
| 13c | Okay | I'm the default for everything **and** Lots to think about | — | **Your Journal.** `mental load` outranks `household/partner`, by design. Not a failure of 13b | | |
| 14 | Good | Feeling hopeful | a **Joy** card | **Rest Card Bingo** if your board is empty, **Your Rest Card** if you have squares marked | | |
| 15 | Thriving | I feel clear and focused | a **Joy** or savour card | same as row 14 | | |

**Note on rows 2, 3 and 4 — this changed again on 6 December.** You caught the
double prompt on your first run: the kit asked you to write *and* the support
card asked you to write, with two different questions. My first fix dropped the
support card, which turned out to be worse — it made the journal card
unreachable on every path that could produce one, which is why you couldn't
test 16 and 17 at all.

Now **neither is dropped. They ask the same thing.** If a card in your care kit
already asked you to write something, the journal card carries *that* question,
so tapping through lands you on the kit's own sentence rather than a second,
different one.

So on rows 2, 3 and 4 the journal support card **should appear.** What to check
is that it and the kit agree — see test 16.

### The journal hand-off — click through on this one

| # | Step | Expect | Pass? | What you actually saw |
|---|---|---|---|---|
| 16 | On row 2 or 3, tap **Take a look** on the journal card | The journal opens with a question already at the top, not a blank box. **If one of your care kit cards told you to write something, the question is that card's line, word for word** — most likely *"Write one compassionate sentence to yourself."* If no kit card asked you to write, you get one of the four identity questions instead, e.g. *"What's something you used to love that you'd like to get back to?"* Either is a pass; two different questions is not | | |
| 16b | On row 4, tap **Take a look** | Same rule. If the kit gave you *"Get one thing out of your head and onto paper"* you land on that line; if it gave you *"Record a voice memo on your phone"* — which is not a writing card — you get a **blank box**, which is correct for a full head | | |
| 17 | Write a line and save | Saves normally, question still shown above it | | |
| 18 | Open `/journal` directly, no link | Blank box with a suggested starter you can take or skip — the old behaviour | | |
| 19 | Open `/journal?prompt=jp-nope` | Blank box. A bad id is ignored rather than breaking the page | | |

### The rules that protect her

| # | Test | Expect | Pass? | What you actually saw |
|---|---|---|---|---|
| 20 | Row 14, then drop to `/check-in?supportTest=0` and do row 14 again | The second time shows no card — once a day | | |
| 21 | Row 14 on two different days | The Rest Card nudge appears **both** days. This is the cooldown exemption working | | |
| 22 | With `?supportTest=0`, on the day's **first** check-in, tap **Not for me** | The card goes. Nothing more is provable today — the once-a-day cap would hide the next card anyway, so a same-day redo tells you nothing | | |
| 22b | **The next day**, flag off, redo that same check-in | A **different** card. The dismissed one never returns. This is the half that actually proves the dismissal, and it cannot be done on the same day | | |

### Test this one LAST. It ends your session.

| # | Test | Expect | Pass? | What you actually saw |
|---|---|---|---|---|
| 23 | Journal an entry containing *"I feel numb"*, then redo row 2 | **No support card at all.** Safety overrides everything, including test mode | | |

**Why it is last, and not where I had it.** Passing this test suppresses *every*
support card for the next 24 hours — not only the journal one, and not only on
row 2. It is the one rule that test mode cannot switch off, by design. The first
time round I listed it as test 20, in the middle, and it silently killed every
row after it: nine check-ins, no cards, and no way to tell a working app from a
broken one.

If you have already run it and need to carry on testing today, the block clears
as soon as that entry is no longer in the last 24 hours — so either wait it out,
or delete that one journal entry and the cards come straight back. Ask me and
I'll do it.

---

## What I got wrong in v1, and what I fixed

**1. The test flag silently lapsed partway through your run.** It was read once
when the page loaded and never again, so every time you navigated back into the
check-in through the app, it was gone. Your data shows it plainly: **16
check-ins yesterday and only 2 support cards shown.** Everything from roughly
row 5 onward was blocked by the ordinary once-a-day rule. Fixed — the flag now
holds for the browser tab.

**2. You had no way to see whether the flag was on.** The TEST MODE badge only
rendered *inside the support card*, so when no card appeared, the one indicator
that would have explained why was missing too. Fixed — it is now a strip across
the top of the flow.

**3. The care kit expectations were unachievable back to back.** I named
specific cards without accounting for the novelty rule, which down-ranks
anything you just saw. Your "Drink a full glass of water" on rows 6, 9 and 10
is that rule working. The table now names the kind of card.

**4. I never told you which time-available to pick**, and at 2 minutes the level
filter removes much of what the rows were testing.

Two things I also fixed that you found:

- **The double journal prompt** on row 2 — the kit and the support card both
  asking you to write. The kit now wins.
- **Test-mode dismissals were being written to your real account.** Tapping
  "Not for me" while testing permanently retired that library row for you.
  Now test mode shows the dismissal and records nothing.

## Still open, and yours to decide

**Rec #74, "Voice memo."** You're right that it's a mismatch — the kit tells her
to leave herself a voice memo and the journal only takes typed text. Two ways
out: reword the rec in Airtable, or build audio capture. The wording is yours to
write; I'm not putting words in her mouth. Flag me when you've picked.
