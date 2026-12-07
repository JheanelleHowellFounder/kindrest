/**
 * Is a link ours, and what is its path here?
 *
 * One answer, because three places were deciding it separately: the ordering
 * (which sorts in-app rows first), the card's "Take a look" button (which
 * routes rather than opening a tab), and the journal carry. They agreed on
 * every row in the library, and disagreed in general — a link to a kindrest.co
 * subdomain sorted as ours and then opened in a new tab as someone else's.
 */

/**
 * Rooted paths are ours by construction. Absolute URLs are ours only on
 * kindrest.co or a subdomain of it — `endsWith('.kindrest.co')` and not
 * `endsWith('kindrest.co')`, so that kindrest.co.evil.test does not read as
 * ours. Anything unparseable is not ours, which is the safe answer: it sorts
 * as off-app and opens in a tab rather than being routed into the app.
 */
export function isInAppLink(link: string | null | undefined): boolean {
  if (!link) return false
  if (link.startsWith('/')) return true
  if (!/^https?:\/\//i.test(link)) return false
  try {
    const host = new URL(link).hostname.replace(/^www\./, '').toLowerCase()
    return host === 'kindrest.co' || host.endsWith('.kindrest.co')
  } catch {
    return false
  }
}

/**
 * The in-app path to route to, for a link `isInAppLink` accepts. Keeps the
 * query and hash, because that is where the journal's carried question lives.
 * Returns null for anything that is not ours, so a caller cannot route a
 * stranger's URL into the app by accident.
 */
export function appPath(link: string | null | undefined): string | null {
  if (!isInAppLink(link)) return null
  const raw = link as string
  if (raw.startsWith('/')) return raw
  try {
    const u = new URL(raw)
    return `${u.pathname}${u.search}${u.hash}` || '/'
  } catch {
    return null
  }
}
