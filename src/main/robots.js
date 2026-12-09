// robots.txt parser: groups by user agent, supports Allow/Disallow, "*"
// wildcards and "$" end anchors, and the longest matching rule wins
// (the behaviour Google documents and most sites expect).

function toRegex(pattern) {
  const anchored = pattern.endsWith('$')
  const body = (anchored ? pattern.slice(0, -1) : pattern)
    .split('*')
    .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
    .join('.*')
  return new RegExp(`^${body}${anchored ? '$' : ''}`)
}

export function parseRobots(text = '', agent = 'workhunt') {
  const groups = []
  const sitemaps = []
  let current = null
  let lastWasAgent = false
  for (const rawLine of String(text).split(/\r?\n/)) {
    const line = rawLine.replace(/#.*/, '').trim()
    const idx = line.indexOf(':')
    if (idx < 0) continue
    const key = line.slice(0, idx).trim().toLowerCase()
    const value = line.slice(idx + 1).trim()
    if (key === 'sitemap') {
      if (value) sitemaps.push(value)
      continue
    }
    if (key === 'user-agent') {
      if (!lastWasAgent) groups.push((current = { agents: [], rules: [] }))
      current.agents.push(value.toLowerCase())
      lastWasAgent = true
      continue
    }
    lastWasAgent = false
    if (!current || (key !== 'allow' && key !== 'disallow')) continue
    if (!value) continue // "Disallow:" with nothing means allow all
    current.rules.push({ allow: key === 'allow', pattern: value, re: toRegex(value) })
  }

  // Use the group naming us if there is one, otherwise the "*" group.
  const mine = groups.filter((g) => g.agents.some((a) => a !== '*' && agent.includes(a)))
  const rules = (mine.length ? mine : groups.filter((g) => g.agents.includes('*'))).flatMap((g) => g.rules)

  const allowed = (path) => {
    let best = null
    for (const r of rules) {
      if (!r.re.test(path)) continue
      if (!best || r.pattern.length > best.pattern.length || (r.pattern.length === best.pattern.length && r.allow)) best = r
    }
    return !best || best.allow
  }
  return { allowed, sitemaps }
}
