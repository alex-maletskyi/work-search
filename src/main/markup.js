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

export function pageTitle(html) {
  const og = html.match(/<meta[^>]+property=["']og:title["'][^>]*content=["']([^"']+)["']/i)?.[1]
  const h1 = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1]
  const title = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]
  return stripHtml(decodeEntities(h1 || og || title || '')).replace(/\s+/g, ' ').trim()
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
