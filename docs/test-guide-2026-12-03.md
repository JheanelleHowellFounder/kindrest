# Test guide — signals, the care kit, and the support card

Build: `https://kindrest-ihrohrg6k-jheanellehowellfounders-projects.vercel.app`

## Before you start

1. **Sign in**, then **hard refresh** (`Cmd+Shift+R`). A stale cached bundle is
   what caused the "card not appearing" dead end on 2 December.
2. Start each check-in from **`/check-in?supportTest=1`**. That flag lets you
   run as many as you like in one sitting — without it you get one support card
   per day and the rest of the table is untestable. You will see a **TEST MODE**
   badge; if you do not, the flag did not stick.
3. **Pick the mood in the first column exactly.** The mood decides which pool
   of recommendations she can reach at all, so a Struggling answer on an
   Overwhelmed day is a different test, not a failed one.
4. Tap **only** the indicator listed, so one signal is being tested at a time.
5. On hard days (Struggling, Overwhelmed) you get **2** care kit cards. On Okay,
   Good and Thriving you get **3**.

Expectations below are the live Support Library and the real recommendation
pools as of 3 December. The care kit column is the **top card**; the others can
be anything.

---

## Two known issues — read first

**1. ~~`mental load` points at Give InKind~~ — fixed 3 December.**
Give InKind carried four signals including `mental load`; being free, it sorted
first alphabetically and beat Your Journal on *"I feel behind on everything"* —
an errands service answering a full head, the mismatch flagged in November. Its
signals are now `meals` and `household/partner` only. Verified: mental load on
a hard day now reaches **Your Journal**.

**2. `isolation` on a hard day depends on your profile's stage.**
PSI is the only hard-day isolation row and it is limited to
pregnant/newborn/infant/toddler. If your profile stage is outside that list, row
5 will show **no card**, and that is the stage gate doing its job, not a bug.

---

## The table

Copy this and fill in the last two columns.

| # | Mood | Tap only this | Expect: top care kit card | Expect: support card | Pass? | What you actually saw |
|---|---|---|---|---|---|---|
| 1 | Struggling | I'm touched out | **Lower the noise** | **No card** — the kit answers this on purpose | | |
| 2 | Overwhelmed | I feel disconnected from myself | **Name one thing that is still yours** | **Your Journal: who you are** — "One question about you, not about the baby." | | |
| 3 | Overwhelmed | I'm completely on autopilot | **Name one thing that is still yours** | **Your Journal: who you are** | | |
| 4 | Struggling | I feel behind on everything | a Mental card — Voice memo, Close every tab, or Get one thing out of your head | **Your Journal** — "Get it out of your head and onto paper." Opens a **blank box**, no question, on purpose | | |
| 5 | Overwhelmed | I feel alone in this | **Read a message from someone who loves you** | **PSI Online Support Groups** — or no card if your stage is past toddler, see known issue 2 | | |
| 6 | Overwhelmed | I haven't slept enough | **Close your eyes for 90 seconds** | **Ask your village** — must name a real person from your circle | | |
| 7 | Struggling | I'm tight and sore all over | **Stretch your shoulders** | **SunnyBay neck and shoulder wrap** | | |
| 8 | Struggling | Headache or physical discomfort | **Stretch your shoulders** | **SunnyBay neck and shoulder wrap** | | |
| 9 | Overwhelmed | I can feel the stress in my body | **Close your eyes for 90 seconds** or **Feel the ground hold you** | **SunnyBay neck and shoulder wrap** | | |
| 10 | Overwhelmed | I haven't eaten much today | anything — `meals` is not routed, by decision | **Give InKind** or **Meal Train** | | |
| 10b | Okay | Lots to think about | a Mental card | **Maple** — free, and it sorts before Your Journal. A shared list is a fair answer on an okay day; tell me if you disagree | | |
| 11 | Okay | I'm a bit on autopilot | an Identity or Reflection card | **The Motherkind Podcast** | | |
| 12 | Okay | My shoulders are tight | a Physical or Movement card | **SunnyBay neck and shoulder wrap** | | |
| 13 | Good | Feeling hopeful | a Joy or small-want card | **Rest Card Bingo** if your board is empty, **Your Rest Card** if you have squares marked | | |
| 14 | Thriving | I feel clear and focused | a celebratory or savour card | same as row 13 | | |

### The journal hand-off — test this one by clicking

| # | Step | Expect | Pass? | What you actually saw |
|---|---|---|---|---|
| 15 | On row 2, tap **Take a look** on the support card | The journal opens with a question already at the top — today it is *"What's something you used to love that you'd like to get back to?"* — not a blank box | | |
| 16 | Write a line and save | It saves normally, with the question still shown above it | | |
| 17 | Open `/journal` directly, no link | A blank box with a suggested starter you can take or skip. The old behaviour, unchanged | | |
| 18 | Open `/journal?prompt=jp-nope` | A blank box. A bad id is ignored rather than breaking the page | | |

### The rules that protect her — worth one pass each

| # | Test | Expect | Pass? | What you actually saw |
|---|---|---|---|---|
| 19 | On any row with a card, tap **Not for me**, then redo that same check-in | That support never comes back — a dismissal is permanent. *(Note: in TEST MODE dismissals are ignored so you can keep testing. To check this one for real, drop `?supportTest=1`.)* | | |
| 20 | Journal an entry containing *"I feel numb"*, then do check-in row 2 | **No support card at all.** Safety overrides everything for 24 hours, including test mode | | |
| 21 | Row 13 twice in a row, without the test flag | The second time shows no card — once a day. The Rest Card is exempt from the longer cooldowns but not from this one | | |
| 22 | Row 13 on two different days | The Rest Card nudge appears **both** days. This is the cooldown exemption working | | |

---

## What I could not verify myself

- **Rows 15–18**, the journal rendering the prompt. `/journal` needs a sign-in,
  and the preview sits behind a Vercel login. The link-building is verified and
  the lookup is unit-tested, but nobody has watched the page draw it. **Test 15
  first** — if it fails, the rest of the journal rows do not matter.
- **Rows 19–22.** The rules are covered by 58 passing tests against the policy,
  but not by a real session.

## If something fails

Note the row number and what you saw, and send it back as-is — the empty
columns are enough. Three things that look like failures and are not:

- A **different** card of the right kind. The top card is what is being tested;
  ties between equally good cards break arbitrarily.
- **No card** on rows 1, 5 and 10. Rows 1 and 10 are by design; row 5 is the
  stage gate.
- Two cards instead of three on rows 1–10. Hard days show two, deliberately.
