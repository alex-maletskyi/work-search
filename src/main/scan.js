import { SOURCES } from './sources/index.js'
import { checkLanguage } from './language.js'
import { scoreJob, compareJobs, matchesRole } from './rank.js'
import { normalize } from './text.js'

const PRUNE_DAYS = 45

// "Junior Front-end Developer" -> "Front-end Developer": the API search is
// wider without seniority words; junior roles still get a ranking bonus.
export function queryForRole(role) {
  return role.replace(/\b(junior|jr\.?|entry[\s-]?level|graduate|medior)\b/gi, '').replace(/\s+/g, ' ').trim() || role
}

// Same job posted on two sites should collapse into one. Some sites prefix the
// title with the company name, so that is removed before comparing.
export function dedupeKey(job) {
  const squash = (s) => normalize(s).replace(/[^a-z0-9]/g, '')
  const company = squash(job.company)
  let title = squash(job.title)
  if (company && title.startsWith(company)) title = title.slice(company.length)
  if (company && title.endsWith(company)) title = title.slice(0, -company.length)
  return `${title}|${company}`
}

async function fetchSource(source, profile, cache, now) {
  if (source.cacheHours && cache[source.id]) {
    const age = (now - new Date(cache[source.id].fetchedAt)) / 36e5
    if (age < source.cacheHours) return { jobs: cache[source.id].jobs, warnings: [], cached: true }
  }
  // A source returns either an array of jobs or { jobs, warnings }.
  const unwrap = (r) => (Array.isArray(r) ? { jobs: r, warnings: [] } : { jobs: r.jobs, warnings: r.warnings || [] })
  let result
  if (source.perRole === false) {
    result = unwrap(await source.search({ keys: profile.keys, profile, cache, now }))
  } else {
    const roles = [...new Set((profile.roles.length ? profile.roles : ['developer']).map(queryForRole))]
    const results = (await Promise.all(roles.map((role) => source.search({ role, keys: profile.keys, profile })))).map(unwrap)
    result = { jobs: results.flatMap((r) => r.jobs), warnings: results.flatMap((r) => r.warnings) }
  }
  if (source.cacheHours) cache[source.id] = { fetchedAt: new Date(now).toISOString(), jobs: result.jobs }
  return { ...result, cached: false }
}

// Pure filter + rank step, separated from fetching so it can be unit tested.
export function processJobs(rawJobs, profile, statuses = {}) {
  const stats = { fetched: rawJobs.length, duplicates: 0, language: 0, irrelevant: 0, location: 0, hidden: 0, excluded: 0, kept: 0 }
  const hiddenKeys = new Set(
    Object.values(statuses).filter((s) => s.status === 'hidden' && s.job).map((s) => dedupeKey(s.job))
  )
  // Collapse duplicates, keeping the copy with the fullest ad text
  // (company pages beat Jooble's short previews).
  const byKey = new Map()
  const seenIds = new Set()
  for (const job of rawJobs) {
    if (!job.title || !job.url) continue
    const key = dedupeKey(job)
    if (seenIds.has(job.id) || byKey.has(key)) {
      stats.duplicates++
      const prev = byKey.get(key)
      if (prev && (job.description || '').length > (prev.description || '').length) byKey.set(key, job)
      continue
    }
    seenIds.add(job.id)
    byKey.set(key, job)
  }

  const kept = []
  for (const [key, job] of byKey) {
    if (statuses[job.id]?.status === 'hidden' || hiddenKeys.has(key)) { stats.hidden++; continue }

    const lang = checkLanguage(job.title, job.description)
    if (!lang.english || lang.requiresOtherLanguage) { stats.language++; continue }

    const scored = scoreJob(job, profile)
    if (scored.excludedBy) { stats.excluded++; continue }
    if (!matchesRole(job, profile.roles) && scored.matchedSkills.length < 2) { stats.irrelevant++; continue }
    if (scored.tier === 'remote' && !profile.includeRemote) { stats.location++; continue }
    if (scored.tier === 'other' && !profile.includeOtherCountries) { stats.location++; continue }

    kept.push({ ...job, ...scored, languageNote: lang.otherLanguageOptional ? 'Dutch/French mentioned as a plus' : '' })
  }
  kept.sort(compareJobs)
  stats.kept = kept.length
  return { jobs: kept, stats }
}

export async function runScan(store, { now = Date.now() } = {}) {
  const { profile, statuses } = store.get()
  const cache = { ...store.get().sourceCache }
  const errors = []
  const perSource = {}
  const raw = []

  const active = SOURCES.filter((s) => profile.enabledSources[s.id] !== false)
  await Promise.all(
    active.map(async (source) => {
      if (!source.isConfigured(profile.keys)) {
        perSource[source.id] = { status: 'missing-key' }
        return
      }
      try {
        const { jobs, warnings, cached } = await fetchSource(source, profile, cache, now)
        perSource[source.id] = { status: cached ? 'cached' : 'ok', count: jobs.length, warnings }
        raw.push(...jobs)
        errors.push(...warnings)
      } catch (err) {
        perSource[source.id] = { status: 'error', error: err.message }
        errors.push(`${source.name}: ${err.message}`)
      }
    })
  )

  const { jobs, stats } = processJobs(raw, profile, statuses)
  const nowIso = new Date(now).toISOString()

  store.update((data) => {
    data.sourceCache = cache
    for (const job of jobs) {
      const prev = data.jobs[job.id]
      data.jobs[job.id] = { ...job, firstSeenAt: prev?.firstSeenAt || nowIso, lastSeenAt: nowIso }
    }
    // Forget untracked jobs we haven't seen for a while.
    const cutoff = now - PRUNE_DAYS * 864e5
    for (const [id, job] of Object.entries(data.jobs)) {
      if (!data.statuses[id] && new Date(job.lastSeenAt) < cutoff) delete data.jobs[id]
    }
    data.lastScan = { at: nowIso, stats, perSource, errors }
  })

  return getResults(store)
}

// Jobs from the latest scan (minus hidden ones), with their tracker status.
export function getResults(store) {
  const data = store.get()
  const lastAt = data.lastScan?.at
  const jobs = Object.values(data.jobs)
    // excludedBy is refreshed by rescore() when the profile is saved, so a new
    // exclude word takes effect right away, without another scan.
    .filter((j) => j.lastSeenAt === lastAt && !j.excludedBy && data.statuses[j.id]?.status !== 'hidden')
    .map((j) => ({ ...j, status: data.statuses[j.id]?.status || 'new', isNew: j.firstSeenAt === lastAt }))
    .sort(compareJobs)
  return { jobs, lastScan: data.lastScan }
}

export function rescore(store) {
  // Re-rank stored jobs after a profile change, without hitting the APIs again.
  store.update((data) => {
    for (const [id, job] of Object.entries(data.jobs)) {
      data.jobs[id] = { ...job, ...scoreJob(job, data.profile) }
    }
  })
}
