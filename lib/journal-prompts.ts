/**
 * Journal starters — a way in for a mother who opens the journal and finds a
 * blank box.
 *
 * Of the first 16 journal entries, 14 came from being prompted somewhere else
 * in the app and only 2 were free writes from this page. The blank box is not
 * the problem; having nothing to answer is.
 *
 * These are deliberately NOT the daily glimmers and NOT the check-in. The
 * check-in already asks her state three ways a day — how are you, your mind,
 * your body, your heart. Anything answerable with a mood belongs there, not
 * here. These ask about her story instead: what happened, who she is, what has
 * changed. Three of them (14, 15, 16 below) exist to show her she has moved,
 * which is the one thing a mother in month four cannot see from the inside.
 *
 * Nothing here produces guilt, a task, or a grievance. Earlier drafts asked
 * what she regretted saying yes to and what would make tomorrow easier; both
 * were cut for turning the journal into a complaint or a to-do list.
 */

import type { SupportSignal } from './types'

export interface JournalPrompt {
  id: string
  text: string
  /** Relative likelihood of being shown. Everything is 1 except the thesis. */
  weight?: number
  /**
   * The check-in signal this prompt answers, where one does.
   *
   * Only `identity` is tagged, and that is not an oversight. These prompts ask
   * about her story, not her state — so most signals have no honest match
   * here. `mental load` in particular is deliberately untagged: when a mother
   * says her brain will not turn off, the right journal is a blank box. "Get it
   * out of your head" is a dump, and handing her a question to answer is one
   * more thing to answer.
   */
  signal?: SupportSignal
}

export const JOURNAL_PROMPTS: JournalPrompt[] = [
  { id: 'jp-say-out-loud',  text: 'What have you been wanting to say out loud but haven’t yet?' },
  { id: 'jp-changed-mind',  text: 'What’s something you’ve changed your mind about recently?' },
  { id: 'jp-on-your-mind',  text: 'Who’s been on your mind lately, and why?' },

  // The one question that is Kindrest's whole thesis asked out loud, so it
  // comes up about twice as often as the rest.
  { id: 'jp-rest-looks',    text: 'What does rest actually look like for you right now?', weight: 2 },

  { id: 'jp-more-room',     text: 'What’s a part of yourself you’d like to make more room for?', signal: 'identity' },
  { id: 'jp-curious',       text: 'What’s something you’re curious about these days?' },
  { id: 'jp-free-day',      text: 'What would you do with a whole free day that belonged only to you?' },
  { id: 'jp-decision',      text: 'What’s a decision you’re sitting with right now?' },
  { id: 'jp-understood',    text: 'What do you wish more people understood about you?', signal: 'identity' },
  { id: 'jp-used-to-love',  text: 'What’s something you used to love that you’d like to get back to?', signal: 'identity' },
  { id: 'jp-proud',         text: 'What’s something you’re proud of that you haven’t said out loud?', signal: 'identity' },

  // Low-effort ways in. Ten seconds to answer, and once she is typing she
  // keeps typing — that is their whole job.
  { id: 'jp-remember',      text: 'What happened today that you want to remember?' },
  { id: 'jp-laugh',         text: 'What’s the last thing that made you laugh out loud?' },

  // Evidence that she has moved.
  { id: 'jp-month-ago',     text: 'What were you worried about a month ago that isn’t true anymore?' },
  { id: 'jp-better-now',    text: 'What are you better at now than you were a year ago?' },
  { id: 'jp-stopped-sorry', text: 'What’s one thing you’ve stopped apologizing for?' },
]

/**
 * Every prompt, weighted-shuffled — she is shown the first and taps "Another"
 * to walk the rest. Shuffling the whole set rather than drawing one at a time
 * is what guarantees she never sees the same question twice in a row.
 *
 * Random rather than deterministic by date: unlike the daily glimmer, there is
 * no reason every mother should see the same starter, and reshuffling means a
 * blank box looks different the second time she opens it.
 */
export function shuffledPrompts(pool: JournalPrompt[] = JOURNAL_PROMPTS): JournalPrompt[] {
  const remaining = [...pool]
  const picked: JournalPrompt[] = []

  while (remaining.length > 0) {
    const total = remaining.reduce((sum, p) => sum + (p.weight ?? 1), 0)
    let target = Math.random() * total

    // Walk the weights until we cross the target. The last item is the
    // fallback, so floating-point drift can never leave us empty-handed.
    let index = remaining.length - 1
    for (let i = 0; i < remaining.length; i++) {
      target -= remaining[i].weight ?? 1
      if (target <= 0) { index = i; break }
    }

    picked.push(remaining[index])
    remaining.splice(index, 1)
  }

  return picked
}

/** Find a prompt by the id carried in `/journal?prompt=<id>`. */
export function promptById(id: string | null | undefined): JournalPrompt | null {
  if (!id) return null
  return JOURNAL_PROMPTS.find(p => p.id === id) ?? null
}

/**
 * The prompt to open the journal with for a given signal, or null.
 *
 * Rotates by day index so a mother who comes back next week gets a different
 * question rather than the same one until she answers it. Deterministic, not
 * random: the link in the card and the page it opens must agree.
 */
export function promptForSignal(
  signal: SupportSignal | null | undefined,
  dayIndex = Math.floor(Date.now() / 86_400_000)
): JournalPrompt | null {
  if (!signal) return null
  const matches = JOURNAL_PROMPTS.filter(p => p.signal === signal)
  if (matches.length === 0) return null
  return matches[((dayIndex % matches.length) + matches.length) % matches.length]
}

/** Just enough of a support card for the prompt rule to work on. */
export interface JournalLinkCard {
  link: string | null
  signal: string | null
}

/** Internal Kindrest links, matched on path so the host can change. */
export function isJournalLink(link: string | null | undefined): boolean {
  if (!link) return false
  try {
    return new URL(link, 'https://kindrest.co').pathname.replace(/\/+$/, '') === '/journal'
  } catch {
    return false
  }
}

/**
 * Add `?prompt=<id>` to a journal link when the chosen signal has a prompt.
 *
 * Signals with no matching prompt are left alone, which is most of them — and
 * `mental load` on purpose. The card that answers a full head should open a
 * blank box, because getting it out of her head is a dump and not a question.
 *
 * A link that already carries a prompt is not second-guessed.
 */
export function withJournalPrompt<T extends JournalLinkCard>(
  card: T,
  dayIndex = Math.floor(Date.now() / 86_400_000)
): T {
  if (!isJournalLink(card.link)) return card
  if (/[?&]prompt=/.test(card.link ?? '')) return card

  const prompt = promptForSignal(card.signal as SupportSignal, dayIndex)
  if (!prompt) return card

  const sep = (card.link ?? '').includes('?') ? '&' : '?'
  return { ...card, link: `${card.link}${sep}prompt=${encodeURIComponent(prompt.id)}` }
}


/** The most a carried question may be, so a crafted link cannot bloat the page. */
export const MAX_ASK_LENGTH = 160

/** Just enough of a recommendation to decide whether it asked her to write. */
export interface WritingRec {
  title?: string | null
  description?: string | null
  category?: string | null
}

/**
 * Words that mean "put this into words on a page".
 *
 * Deliberately not `category === 'Reflection'`, which is what the first attempt
 * at this used and why it misfired: Reflection holds "Record a voice memo on
 * your phone" (nothing to do with writing) and misses "Get one thing out of
 * your head and onto paper" (filed under Micro Practice). Category describes
 * the kind of restoration, not the medium.
 */
const TITLE_WRITING = [
  'write', 'writing', 'wrote', 'onto paper', 'on paper', 'journal', 'jot',
]

/** In a title, these mean she is being asked to speak rather than write. */
const TITLE_SPEAKING = [
  'voice memo', 'voice note', 'record', 'out loud', 'aloud', 'say it',
]

/**
 * In a description, only an explicit instruction counts.
 *
 * "Draw, cook, paint, write, design" offers writing as one creative option
 * among five and is not an ask to write; "Write it down" is. A bare "write"
 * in the body is therefore not enough — the phrase has to be imperative.
 */
const BODY_WRITING = [
  'write it down', 'write them down', 'write down', 'writing it down',
  'onto paper', 'on paper', 'jot', 'make a list',
]

/** A spoken alternative in the body marks the card as a menu, not an ask. */
const BODY_SPEAKING = [
  'say it out loud', 'say it to yourself', 'out loud', 'aloud', 'voice memo',
]

/**
 * Did this care kit card already ask her to put something into words on a page?
 *
 * Used to decide whether the journal support card below the kit would be a
 * second, different question. When it would, the card carries the kit's
 * question instead of asking its own — one ask, in one place, honoured by the
 * page it opens.
 *
 * Heuristic by necessity: the only signal available is the founder's own copy,
 * and Airtable has no field for this. The library is small and the predicate is
 * tested against every live recommendation, so a reword that changes the answer
 * shows up as a failing test rather than as a silent wrong card.
 */
export function asksHerToWrite(rec: WritingRec | null | undefined): boolean {
  if (!rec) return false
  const title = (rec.title ?? '').toLowerCase()

  // The title is the ask; the body only elaborates on it. So a title that
  // names the medium settles it either way — "Record a voice memo on your
  // phone" is not writing even though its body says "start with", and "Get one
  // thing out of your head and onto paper" is writing even though its body
  // offers saying it out loud as an alternative.
  if (TITLE_SPEAKING.some(w => title.includes(w))) return false
  if (TITLE_WRITING.some(w => title.includes(w))) return true

  // Title silent on the medium: fall back to the body, but only for an
  // instruction, not a menu. "Say it out loud, write it down, or just sit with
  // it" offers writing as one of three equal options and is not an ask to
  // write; "Write it down. Three things" is. A speaking alternative in the body
  // is what tells the two apart — and it cannot overrule a title that already
  // named paper, which is why this runs after the title checks.
  const body = (rec.description ?? '').toLowerCase()
  if (!BODY_WRITING.some(w => body.includes(w))) return false
  return !BODY_SPEAKING.some(w => body.includes(w))
}

/**
 * Point a journal card at the question the care kit already asked.
 *
 * Replaces an earlier rule that dropped the support card whenever the kit held
 * a Reflection recommendation. That removed the double prompt by removing the
 * hand-off: on every path that could produce a journal card the kit had already
 * been steered toward Reflection by the same signal, so the card never
 * appeared and the journal prompt feature was unreachable.
 *
 * Carrying the question keeps both: she is asked once, and the page she lands
 * on asks the same thing.
 *
 * The kit's question REPLACES a signal's own rotating prompt, which is the
 * whole point and was worth getting wrong once to find: withJournalPrompt runs
 * first and stamps `?prompt=` for `identity`, so an earlier version of this
 * function that refused to overwrite it left the kit saying one thing and the
 * journal asking another — the exact double prompt this is meant to end. A
 * question already carried here is left alone, since that is this rule's own
 * work and not a competing one.
 */
export function withKitQuestion<T extends JournalLinkCard>(card: T, question: string | null): T {
  if (!isJournalLink(card.link)) return card
  if (/[?&]ask=/.test(card.link ?? '')) return card

  const clean = (question ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_ASK_LENGTH)
  if (!clean) return card

  const url = new URL(card.link as string, 'https://kindrest.co')
  url.searchParams.delete('prompt')
  url.searchParams.set('ask', clean)
  const rebuilt = `${url.pathname}${url.search}`
  const absolute = /^https?:\/\//.test(card.link as string)
  return { ...card, link: absolute ? `${url.origin}${rebuilt}` : rebuilt }
}

/** Read a carried question back off a link or a query string, bounded. */
export function askFromQuery(search: string | null | undefined): string | null {
  if (!search) return null
  const raw = new URLSearchParams(search).get('ask')
  if (!raw) return null
  const clean = raw.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim()
  return clean ? clean.slice(0, MAX_ASK_LENGTH) : null
}
