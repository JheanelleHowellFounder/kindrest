/**
 * Journal prompt routing.
 *
 *   npm run test:journal
 *
 * The promise being kept: a support card that sends her to the journal takes
 * the question with it, so the page opens on something to answer rather than a
 * blank box and a fresh shuffle.
 */

import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import {
  JOURNAL_PROMPTS, promptById, promptForSignal, shuffledPrompts, withJournalPrompt,
  worthCarryingToJournal, withKitQuestion, askFromQuery, MAX_ASK_LENGTH,
} from './journal-prompts'

/** The shape a real support card has, so the passthrough can be checked. */
interface TestCard {
  id: string
  name: string
  whyItHelps: string
  link: string | null
  signal: string | null
}

const card = (over: Partial<TestCard> = {}): TestCard => ({
  id: 'r_x',
  name: 'Your Journal',
  whyItHelps: 'why',
  link: 'https://kindrest.co/journal',
  signal: 'identity',
  ...over,
})

describe('finding a prompt', () => {
  test('by id', () => {
    assert.equal(promptById('jp-rest-looks')?.text,
      'What does rest actually look like for you right now?')
  })

  test('an unknown id is null, not a throw', () => {
    assert.equal(promptById('jp-nope'), null)
    assert.equal(promptById(null), null)
    assert.equal(promptById(''), null)
  })

  test('every id is unique — the URL depends on it', () => {
    const ids = JOURNAL_PROMPTS.map(p => p.id)
    assert.equal(new Set(ids).size, ids.length)
  })

  test('identity is the only signal tagged, on purpose', () => {
    const tagged = Array.from(new Set(JOURNAL_PROMPTS.filter(p => p.signal).map(p => p.signal)))
    assert.deepEqual(tagged, ['identity'])
  })

  test('mental load has no prompt — a full head wants a blank box', () => {
    assert.equal(promptForSignal('mental load'), null)
  })

  test('an untagged signal is null, not a wrong answer', () => {
    for (const s of ['sleep', 'meals', 'body tension', 'isolation', 'doing well'] as const) {
      assert.equal(promptForSignal(s), null, `${s} should have no prompt`)
    }
  })
})

describe('rotation', () => {
  test('identity rotates rather than fixing on one question', () => {
    const seen = new Set<string>()
    for (let day = 0; day < 8; day++) seen.add(promptForSignal('identity', day)!.id)
    assert.ok(seen.size > 1, 'the same question every day')
  })

  test('the same day always gives the same question', () => {
    // The link in the card and the page it opens have to agree.
    assert.equal(promptForSignal('identity', 42)!.id, promptForSignal('identity', 42)!.id)
  })

  test('a negative day index does not crash or return undefined', () => {
    assert.ok(promptForSignal('identity', -3)?.id)
  })

  test('every rotated prompt is actually tagged identity', () => {
    for (let day = 0; day < 12; day++) {
      assert.equal(promptForSignal('identity', day)!.signal, 'identity')
    }
  })
})

describe('the link the card carries', () => {
  test('an identity journal card gains a prompt', () => {
    const out = withJournalPrompt(card(), 0)
    assert.match(out.link!, /\/journal\?prompt=jp-/)
    assert.ok(promptById(new URL(out.link!).searchParams.get('prompt')))
  })

  test('a mental load journal card is left alone', () => {
    const out = withJournalPrompt(card({ signal: 'mental load' }), 0)
    assert.equal(out.link, 'https://kindrest.co/journal')
  })

  test('an outside link is never touched', () => {
    const out = withJournalPrompt(card({
      signal: 'identity', link: 'https://example.test/podcast',
    }), 0)
    assert.equal(out.link, 'https://example.test/podcast')
  })

  test('a link that already has a prompt is not second-guessed', () => {
    const out = withJournalPrompt(card({
      link: 'https://kindrest.co/journal?prompt=jp-proud',
    }), 0)
    assert.equal(out.link, 'https://kindrest.co/journal?prompt=jp-proud')
  })

  test('an existing query string is preserved', () => {
    const out = withJournalPrompt(card({
      link: 'https://kindrest.co/journal?from=card',
    }), 0)
    assert.match(out.link!, /\?from=card&prompt=jp-/)
  })

  test('a trailing slash still counts as the journal', () => {
    const out = withJournalPrompt(card({ link: 'https://kindrest.co/journal/' }), 0)
    assert.match(out.link!, /prompt=jp-/)
  })

  test('a path that merely contains "journal" is not the journal', () => {
    // /journal-archive must not be mistaken for the write page.
    const out = withJournalPrompt(card({ link: 'https://kindrest.co/journal-archive' }), 0)
    assert.equal(out.link, 'https://kindrest.co/journal-archive')
  })

  test('a missing or broken link does not throw', () => {
    assert.doesNotThrow(() => withJournalPrompt(card({ link: null as any }), 0))
    assert.doesNotThrow(() => withJournalPrompt(card({ link: 'not a url' }), 0))
  })

  test('nothing else about the card changes', () => {
    const input = card()
    const out = withJournalPrompt(input, 0)
    assert.equal(out.id, input.id)
    assert.equal(out.name, input.name)
    assert.equal(out.whyItHelps, input.whyItHelps)
    assert.equal(out.signal, input.signal)
  })
})

describe('the blank box still works', () => {
  test('shuffling returns every prompt, once', () => {
    const out = shuffledPrompts()
    assert.equal(out.length, JOURNAL_PROMPTS.length)
    assert.equal(new Set(out.map(p => p.id)).size, JOURNAL_PROMPTS.length)
  })
})

describe('does the kit card hold a question worth carrying?', () => {
  // Real copy from the live library. These are the cards that decided the
  // shape of the rule, so they are the ones worth pinning: each was judged by
  // hand first and the predicate was changed until it agreed.
  const rec = (title: string, description = '', category = 'Reflection') =>
    ({ title, description, category })

  test('a title that says write, does', () => {
    for (const t of [
      'Write one compassionate sentence to yourself',
      'Write: Right now I wish someone knew…',
      'Write a letter to yourself from six months ago',
      'Write down your values and look at how your week reflected them',
      'Write your three non-negotiables for tomorrow',
    ]) assert.equal(worthCarryingToJournal(rec(t)), true, t)
  })

  test('a title that says paper, does — even when the body offers speaking', () => {
    // #43. Its whole point is getting it out of her head; the medium is
    // explicitly "does not matter". An earlier version of this rule excluded it
    // on "say it out loud" and so missed the one card that says the same thing
    // as the journal card itself.
    assert.equal(worthCarryingToJournal(rec(
      'Get one thing out of your head and onto paper',
      'Not to solve it, just to stop carrying it. Write it down, type it in your notes app, or say it out loud to yourself. The medium does not matter.',
      'Micro Practice',
    )), true)
  })

  test('a voice memo is not writing', () => {
    // #74. This is the card that broke row 4: category Reflection, nothing to
    // do with writing, and the first version of the rule keyed on category.
    assert.equal(worthCarryingToJournal(rec(
      'Record a voice memo on your phone',
      'Open the voice memo app on your phone and press record. Start with right now I feel... and see what comes out. Sometimes saying the thing out loud is what finally lets you set it down.',
    )), false)
  })

  test('speaking named in the title is excluded however reflective it sounds', () => {
    // #46. A question, but one she says to herself, not one to answer on paper.
    assert.equal(worthCarryingToJournal(rec(
      'Say out loud: "I only have to handle right now"',
      'Just that sentence, to yourself.',
    )), false)
  })

  test('writing as one creative option among many does not carry', () => {
    // #20. "write" appears, but so do draw, cook, paint and design.
    assert.equal(worthCarryingToJournal(rec(
      'Do something creative for 10 minutes',
      'Draw, cook, paint, write, design - whatever feels right and free and fun.',
      'Joy',
    )), false)
  })

  test('a menu that includes writing DOES carry', () => {
    // #52 and #11. Both offer speaking, writing and doing nothing as equals.
    //
    // This assertion was false until 6 December, when the rule's job changed.
    // While a match meant deleting her support card, a menu was rightly
    // excluded — too thin a basis for taking an offer away. Now a match only
    // decides where "Take a look" lands, and landing on a question the card
    // itself suggested writing about beats landing on a blank box. The founder
    // spotted the gap: cards that could point her at something specific to
    // journal about were being skipped.
    assert.equal(worthCarryingToJournal(rec(
      'Check in: what emotion is actually here right now?',
      'Say it out loud, write it down, or just sit with it for a moment.',
    )), true)
    assert.equal(worthCarryingToJournal(rec(
      'Celebrate one small win',
      'Gently acknowledge it whether you say it to yourself, write it down or get a small treat!',
    )), true)
  })

  test('an action with nothing to answer does not carry', () => {
    // #5, #48, #31, #70 — the cards that mention a medium but point at a deed.
    for (const [t, d] of [
      ['Text someone safe', 'Send a short message to someone who feels easy.'],
      ['Read a message from someone who loves you', 'Scroll back and find one.'],
      ['Color something, no goal, no rules', 'Pick any colour and fill a shape.'],
    ] as const) {
      assert.equal(worthCarryingToJournal(rec(t, d, 'Connection')), false, t)
    }
  })

  test('an instruction in the body counts when the title is silent', () => {
    // #25 and #19 — the title names no medium, the body is imperative.
    assert.equal(worthCarryingToJournal(rec(
      'Name 3 things you’re grateful for', 'Write it down. Three things - real ones.',
    )), true)
    assert.equal(worthCarryingToJournal(rec(
      'Plan one small future support',
      'Set a timer for 5 minutes. Write down 1 thing that would be helpful for you.',
      'Practical Support',
    )), true)
  })

  test('category is never the deciding factor', () => {
    // The bug this rule replaced: Reflection holds both #74 and #30.
    assert.equal(worthCarryingToJournal(rec('Take a picture just for you', 'Point your camera at something.')), false)
    assert.equal(worthCarryingToJournal(rec('Write it out', 'Anything.', 'Joy')), true)
  })

  test('nothing, or a card with no words, does not throw', () => {
    assert.equal(worthCarryingToJournal(null), false)
    assert.equal(worthCarryingToJournal(undefined), false)
    assert.equal(worthCarryingToJournal({} as any), false)
    assert.equal(worthCarryingToJournal(rec('', '')), false)
  })
})

describe('carrying the kit’s question into the journal', () => {
  const journal = (link = 'https://kindrest.co/journal') =>
    ({ link, signal: 'identity' as string | null })

  test('the question rides along on the link', () => {
    const out = withKitQuestion(journal(), 'Write one compassionate sentence to yourself')
    assert.equal(askFromQuery(new URL(out.link!).search),
      'Write one compassionate sentence to yourself')
  })

  test('the kit’s question replaces a signal’s rotating prompt', () => {
    // This assertion was the other way round for an hour, and a replay against
    // the live library caught it: withJournalPrompt stamps ?prompt= for
    // identity before this runs, so refusing to overwrite it left the kit
    // saying one thing and the journal asking another.
    const out = withKitQuestion(
      journal('https://kindrest.co/journal?prompt=jp-proud'),
      'Write one compassionate sentence to yourself',
    )
    assert.equal(new URL(out.link!).searchParams.get('prompt'), null)
    assert.equal(askFromQuery(new URL(out.link!).search),
      'Write one compassionate sentence to yourself')
  })

  test('a relative link stays relative', () => {
    const out = withKitQuestion({ link: '/journal?prompt=jp-proud', signal: 'identity' }, 'Write it down')
    assert.equal(out.link, '/journal?ask=Write+it+down')
  })

  test('an ask already on the link is not doubled', () => {
    const out = withKitQuestion(journal('https://kindrest.co/journal?ask=First'), 'Second')
    assert.equal(out.link, 'https://kindrest.co/journal?ask=First')
  })

  test('an outside link is never touched', () => {
    const out = withKitQuestion({ link: 'https://example.test/podcast', signal: 'identity' }, 'Write something')
    assert.equal(out.link, 'https://example.test/podcast')
  })

  test('an empty or whitespace question changes nothing', () => {
    assert.equal(withKitQuestion(journal(), '').link, 'https://kindrest.co/journal')
    assert.equal(withKitQuestion(journal(), '   ').link, 'https://kindrest.co/journal')
    assert.equal(withKitQuestion(journal(), null).link, 'https://kindrest.co/journal')
  })

  test('an existing query string is preserved', () => {
    const out = withKitQuestion(journal('https://kindrest.co/journal?from=card'), 'Write it down')
    assert.match(out.link!, /\?from=card&ask=/)
  })

  test('a long question is cut rather than allowed to bloat the page', () => {
    const out = withKitQuestion(journal(), 'x'.repeat(500))
    assert.equal(askFromQuery(new URL(out.link!).search)!.length, MAX_ASK_LENGTH)
  })

  test('nothing else about the card changes', () => {
    const input = journal()
    const out = withKitQuestion(input, 'Write it down')
    assert.equal(out.signal, input.signal)
  })
})

describe('reading the carried question back', () => {
  test('a plain question survives the round trip', () => {
    const out = withKitQuestion({ link: 'https://kindrest.co/journal', signal: null }, 'Write: Right now I wish someone knew…')
    assert.equal(askFromQuery(new URL(out.link!).search), 'Write: Right now I wish someone knew…')
  })

  test('control characters are stripped, not rendered', () => {
    assert.equal(askFromQuery('?ask=' + encodeURIComponent('Write\u0000 it\u001f down')), 'Write it down')
  })

  test('a missing or empty ask is null', () => {
    assert.equal(askFromQuery('?ask='), null)
    assert.equal(askFromQuery('?other=1'), null)
    assert.equal(askFromQuery(''), null)
    assert.equal(askFromQuery(null), null)
  })

  test('an over-long ask in a crafted link is bounded', () => {
    assert.equal(askFromQuery('?ask=' + 'y'.repeat(900))!.length, MAX_ASK_LENGTH)
  })
})
