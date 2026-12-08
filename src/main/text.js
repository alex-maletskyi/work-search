// Shared text helpers used by filtering and ranking.

export function stripHtml(html = '') {
  return String(html)
    .replace(/<(br|\/p|\/li|\/h\d)\s*\/?>/gi, '\n')
    .replace(/<li[^>]*>/gi, '• ')
    // Inline tags (bold, links...) sit inside sentences: drop them without a space.
    .replace(/<\/?(b|i|u|em|strong|span|a|code|small|sup|sub|font|mark)\b[^>]*>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&rsquo;|&lsquo;/g, "'")
    .replace(/&[a-z]+;/gi, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n\n')
    .trim()
}

// Some feeds (Greenhouse) send HTML as escaped entities: "&lt;p&gt;".
export function decodeEntities(text = '') {
  return String(text)
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
}

// Lowercase and unify common spelling variants so "Front-End", "front end"
// and "frontend" all compare equal.
export function normalize(text = '') {
  return String(text)
    .toLowerCase()
    .replace(/front[\s-]?end/g, 'frontend')
    .replace(/back[\s-]?end/g, 'backend')
    .replace(/full[\s-]?stack/g, 'fullstack')
    .replace(/\breact\.?js\b/g, 'react')
    .replace(/\bvue\.?js\b/g, 'vue')
    .replace(/\bnode\.?js\b/g, 'node')
    .replace(/\bnext\.?js\b/g, 'nextjs')
    .replace(/\bjs\b/g, 'javascript')
    .replace(/\bts\b/g, 'typescript')
    .replace(/\s+/g, ' ')
}

function escapeRegex(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

// Word-boundary match that also works for terms like "c#", "c++" or ".net".
export function containsTerm(normalizedText, term) {
  const t = normalize(term).trim()
  if (!t) return false
  const re = new RegExp(`(^|[^a-z0-9+#])${escapeRegex(t)}(?=$|[^a-z0-9+#])`, 'i')
  return re.test(normalizedText)
}
