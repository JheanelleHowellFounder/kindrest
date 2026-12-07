/**
 * One answer to "is this link ours", because three places used to decide it
 * separately and only agreed by luck.
 */
import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import { isInAppLink, appPath } from './links'

describe('is this link ours', () => {
  test('a rooted path is ours', () => {
    assert.equal(isInAppLink('/journal'), true)
    assert.equal(isInAppLink('/rest-card?from=kit'), true)
  })

  test('kindrest.co and its subdomains are ours', () => {
    assert.equal(isInAppLink('https://kindrest.co/journal'), true)
    assert.equal(isInAppLink('https://www.kindrest.co/journal'), true)
    assert.equal(isInAppLink('https://app.kindrest.co/journal'), true)
    assert.equal(isInAppLink('HTTPS://KINDREST.CO/journal'), true)
  })

  test('a lookalike host is not ours', () => {
    // The whole reason for endsWith('.kindrest.co') rather than
    // endsWith('kindrest.co'): routing this into the app would be a redirect
    // to a stranger's site wearing our name.
    assert.equal(isInAppLink('https://kindrest.co.evil.test/journal'), false)
    assert.equal(isInAppLink('https://notkindrest.co/journal'), false)
  })

  test('someone else is not ours', () => {
    assert.equal(isInAppLink('https://www.walmart.com/ip/thing'), false)
    assert.equal(isInAppLink('https://podcasts.apple.com/us/podcast/x'), false)
  })

  test('nothing, junk and non-http schemes are not ours', () => {
    // Not ours is the safe answer: it opens in a tab instead of being routed in.
    assert.equal(isInAppLink(null), false)
    assert.equal(isInAppLink(undefined), false)
    assert.equal(isInAppLink(''), false)
    assert.equal(isInAppLink('not a url'), false)
    assert.equal(isInAppLink('journal'), false)
    assert.equal(isInAppLink('javascript:alert(1)'), false)
    assert.equal(isInAppLink('data:text/html,<p>x'), false)
  })

  test('a bare relative link no longer resolves against kindrest.co', () => {
    // The old test used new URL(link, 'https://kindrest.co'), which turned
    // "journal" into https://kindrest.co/journal and called it ours.
    assert.equal(appPath('journal'), null)
  })
})

describe('where it goes in the app', () => {
  test('keeps the query, which is where the carried question lives', () => {
    assert.equal(appPath('https://kindrest.co/journal?ask=what%20is%20here'),
      '/journal?ask=what%20is%20here')
    assert.equal(appPath('/journal?prompt=jp-used-to-love'), '/journal?prompt=jp-used-to-love')
  })

  test('keeps the hash', () => {
    assert.equal(appPath('https://kindrest.co/rest-card#squares'), '/rest-card#squares')
  })

  test('the bare origin becomes the root', () => {
    assert.equal(appPath('https://kindrest.co'), '/')
  })

  test('a stranger cannot be routed into the app', () => {
    assert.equal(appPath('https://www.walmart.com/ip/thing'), null)
    assert.equal(appPath('https://kindrest.co.evil.test/journal'), null)
  })
})
