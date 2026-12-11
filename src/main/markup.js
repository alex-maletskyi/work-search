// Small, dependency-free helpers for reading HTML and XML job pages. They are
// deliberately forgiving: careers pages are messy and we only need a few bits.
import { decodeEntities, stripHtml } from './text.js'

// --- XML (Personio, Teamtailor RSS) ---------------------------------------

const unwrapCdata = (s) => s.replace(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/, '$1')

export function xmlBlocks(xml, tag) {
  const re = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, 'gi')
  return [...String(xml).matchAll(re)].map((m) => m[1])
}

export function xmlText(xml, tag) {
  const block = xmlBlocks(xml, tag)[0]
  if (block == null) return ''
  const raw = unwrapCdata(block)
  // CDATA content is raw HTML; non-CDATA content is entity-encoded.
  return (/<!\[CDATA\[/.test(block) ? raw : decodeEntities(raw)).trim()
}

// --- HTML -------------------------------------------------------------------

const clean = (s) => stripHtml(decodeEntities(s || '')).replace(/\s+/g, ' ').trim()
const meta = (html, prop) =>
  html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${prop}["'][^>]*content=["']([^"']*)["']`, 'i'))?.[1] ||
  html.match(new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name)=["']${prop}["']`, 'i'))?.[1] ||
  ''
// Headings that are a logo or a link home, not the page's subject.
const LOGO = /\b(home\s*page|homepage|logo|go to home|back to home)\b/i
const words = (s) => new Set(normalizeWords(s))
function normalizeWords(s) {
  return String(s)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .split(/[^a-z0-9+#]+/)
    .filter((w) => w.length > 1)
}

// The ad's title. Candidates, in order: main headings (h1) that aren't a
// logo, the share title (og:title), the browser tab title without the
// " - Company" part, then smaller headings. With `hint` (the title shown in
// the job list) the candidate that best matches it wins, and the hint itself
// is used when nothing on the page matches.
export function pageTitle(html, hint = '') {
  html = String(html).replace(/<(script|style|noscript|template)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
  const site = clean(meta(html, 'og:site_name')).toLowerCase()
  const usable = (t) => t && t.length > 2 && t.length < 160 && !LOGO.test(t) && t.toLowerCase() !== site
  const noHeader = html.replace(/<(header|nav)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
  const h1s = [...noHeader.matchAll(/<h1[^>]*>([\s\S]*?)<\/h1>/gi)].map((m) => clean(m[1]))
  const og = clean(meta(html, 'og:title'))
  const tab = clean(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]).split(/\s+[-|–—]\s+/)[0]
  const h2s = [...noHeader.matchAll(/<h2[^>]*>([\s\S]*?)<\/h2>/gi)].slice(0, 5).map((m) => clean(m[1]))
  const candidates = [...new Set([...h1s, og, tab, ...h2s].filter(usable))]
  const listTitle = clean(hint)
  if (!listTitle) return candidates[0] || ''
  const want = words(listTitle)
  let best = ''
  let bestScore = 0
  for (const c of candidates) {
    const have = [...words(c)]
    if (!have.length) continue
    const common = have.filter((w) => want.has(w)).length
    // Share of the candidate's words found in the list title (list titles
    // can carry extra words, e.g. "React Developer Brussels Permanent").
    const score = common / have.length + common / 100
    if (score > bestScore) {
      best = c
      bestScore = score
    }
  }
  return bestScore >= 0.6 ? best : listTitle
}

// Text of the page as lines, one per block (div, p, li, dt, dd, td...).
function blockLines(html) {
  return decodeEntities(
    String(html)
      .replace(/<(script|style|noscript|template|svg)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<\/?(div|p|li|ul|ol|dl|dt|dd|tr|td|th|table|h[1-6]|section|article|header|footer|label|br)\b[^>]*>/gi, '\n')
      .replace(/<[^>]+>/g, ' ')
  )
    .split('\n')
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
}

const LOCATION_LABEL = /^(?:(?:primary|work|job|office)\s+)?(?:locations?|locatie|standplaats|werklocatie|werkplaats|lieu(?: de travail)?|localisation|arbeitsort|standort|city)\s*(?:[:：]\s*(.*))?$/i

// "Location: Zaventem" / "Primary Location" + "Zaventem" on the next line.
export function textLocation(html) {
  const lines = blockLines(html)
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(LOCATION_LABEL)
    if (!m) continue
    const value = (m[1] || lines[i + 1] || '').replace(/^[:：]\s*/, '').trim()
    if (value.length >= 2 && value.length <= 80 && value.split(' ').length <= 8 && !LOCATION_LABEL.test(value)) return value
  }
  return ''
}

// Readable text of the page's main content, without menus, scripts or footers.
export function mainText(html) {
  let body = html.match(/<main[^>]*>([\s\S]*?)<\/main>/i)?.[1] || html.match(/<article[^>]*>([\s\S]*?)<\/article>/i)?.[1] || html
  body = body
    .replace(/<(script|style|noscript|svg|nav|header|footer|form)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
  return stripHtml(body).slice(0, 15000)
}

// schema.org JobPosting objects from <script type="application/ld+json">.
// This is the format Google Jobs reads, so most careers sites include it.
export function jobPostingsFromJsonLd(html) {
  const out = []
  const scripts = html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)
  const visit = (node) => {
    if (!node || typeof node !== 'object') return
    if (Array.isArray(node)) return node.forEach(visit)
    const type = [].concat(node['@type'] || [])
    if (type.includes('JobPosting')) out.push(node)
    if (node['@graph']) visit(node['@graph'])
  }
  for (const [, raw] of scripts) {
    try {
      visit(JSON.parse(raw.trim()))
    } catch {
      // ignore broken JSON-LD blocks
    }
  }
  return out
}

export function jsonLdLocation(posting) {
  const places = [].concat(posting.jobLocation || [])
  const parts = places.map((p) => {
    const a = p?.address || {}
    if (typeof a === 'string') return a
    return [a.addressLocality, a.addressRegion, a.addressCountry?.name || a.addressCountry].filter(Boolean).join(', ')
  })
  return [...new Set(parts.filter(Boolean))].join(' / ')
}

// All <a href> links of a page as { url, text }, resolved to absolute URLs.
// Also picks up <link rel="next"> so pagination can be followed.
export function links(html, baseUrl) {
  const out = []
  // Ignore markup inside scripts/templates: it isn't on the page (yet).
  html = String(html).replace(/<(script|template|noscript)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
  for (const [, attrs, inner] of html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
    const href = attrs.match(/\bhref\s*=\s*["']([^"'#][^"']*)["']/i)?.[1]
    if (!href) continue
    try {
      // A job card link often wraps the title in a heading, next to other
      // details (place, contract type): keep the heading as the title.
      const heading = inner.match(/<h[1-6][^>]*>([\s\S]*?)<\/h[1-6]>/i)?.[1]
      out.push({
        url: new URL(decodeEntities(href), baseUrl),
        text: stripHtml(decodeEntities(inner)).replace(/\s+/g, ' ').trim(),
        heading: heading ? stripHtml(decodeEntities(heading)).replace(/\s+/g, ' ').trim() : '',
        rel: attrs.match(/\brel\s*=\s*["']([^"']+)["']/i)?.[1] || ''
      })
    } catch {
      // skip malformed links
    }
  }
  for (const [tag] of html.matchAll(/<link\b[^>]*>/gi)) {
    if (!/\brel\s*=\s*["']next["']/i.test(tag)) continue
    const href = tag.match(/\bhref\s*=\s*["']([^"']+)["']/i)?.[1]
    try {
      if (href) out.push({ url: new URL(decodeEntities(href), baseUrl), text: '', rel: 'next' })
    } catch {
      // ignore
    }
  }
  return out
}

// <loc> entries of a sitemap.xml (either a URL list or a sitemap index).
export function sitemapLocs(xml) {
  const isIndex = /<sitemapindex[\s>]/i.test(xml)
  const locs = [...String(xml).matchAll(/<loc>\s*(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?\s*<\/loc>/gi)].map((m) => decodeEntities(m[1].trim()))
  return { isIndex, locs }
}
