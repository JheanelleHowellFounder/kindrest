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
