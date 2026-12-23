import { SOURCES } from './sources/index.js'
import { checkLanguage } from './language.js'
import { scoreJob, compareJobs, matchesRole } from './rank.js'
import { normalize } from './text.js'

const PRUNE_DAYS = 45

// Fingerprint of the app's code, set at build time (electron.vite.config.js).
const CODE_VERSION = typeof __CODE_VERSION__ === 'undefined' ? 'dev' : __CODE_VERSION__

// Saved source results are only reused by the code that made them, so a fix
// to a reader shows up at the next scan instead of up to 12 hours later.
export function cacheForVersion(sourceCache = {}, codeVersion) {
  return sourceCache.codeVersion === codeVersion ? { ...sourceCache } : { codeVersion }
}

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

const fresh = (entry, hours, now) => entry && (now - new Date(entry.fetchedAt)) / 36e5 < hours

// One search per role. With cacheHours, each role's result is saved on its own,
// so a rescan only calls the API for roles that are new or whose result expired
// (Jooble's free key allows 100 calls a day).
async function searchPerRole(source, profile, cache, now) {
  const roles = [...new Set((profile.roles.length ? profile.roles : ['developer']).map(queryForRole))]
  const saved = source.cacheHours ? (cache[source.id] = keepFresh(cache[source.id], source.cacheHours, now)) : {}
  let fetched = 0
  const failed = []
  const results = await Promise.all(
    roles.map(async (role) => {
      if (fresh(saved[role], source.cacheHours, now)) return { jobs: saved[role].jobs, warnings: [] }
      fetched++
      try {
        const result = unwrap(await source.search({ role, keys: profile.keys, profile }))
        // A role read only in part isn't saved, so the next scan reads it again.
        if (source.cacheHours && !result.partial) saved[role] = { fetchedAt: new Date(now).toISOString(), jobs: result.jobs }
        return result
      } catch (err) {
        failed.push(err)
        return { jobs: [], warnings: [] }
      }
    })
  )
  // Every role failed (e.g. a wrong key): the source failed. Some failed: show
  // what was read and say the rest comes on the next scan.
  if (failed.length && failed.length === fetched && fetched === roles.length) throw failed[0]
  const warnings = results.flatMap((r) => r.warnings)
  if (failed.length) {
    const reason = failed.find((e) => e.until) ? 'the site asked the app to slow down' : failed[0].message
    warnings.push(`${source.name}: ${roles.length - failed.length} of ${roles.length} roles read (${reason}). The rest will be read on the next scan.`)
  }
  return { jobs: results.flatMap((r) => r.jobs), warnings, cached: fetched === 0 }
}

// Drops expired roles (and the old whole-source format) from a per-role cache.
function keepFresh(entries, hours, now) {
  if (!entries || entries.fetchedAt) return {}
  return Object.fromEntries(Object.entries(entries).filter(([, entry]) => fresh(entry, hours, now)))
}

// A source returns either an array of jobs or { jobs, warnings }.
const unwrap = (r) => (Array.isArray(r) ? { jobs: r, warnings: [] } : { jobs: r.jobs, warnings: r.warnings || [], report: r.report, partial: r.partial })

async function fetchSource(source, profile, cache, now) {
  if (source.perRole !== false) return searchPerRole(source, profile, cache, now)
  if (fresh(cache[source.id], source.cacheHours, now)) return { jobs: cache[source.id].jobs, warnings: [], cached: true }
  const result = unwrap(await source.search({ keys: profile.keys, profile, cache, now }))
  if (source.cacheHours) cache[source.id] = { fetchedAt: new Date(now).toISOString(), jobs: result.jobs }
  return { ...result, cached: false }
}

// Where a job came from: the same title + company from the same origin is
// two different ads (e.g. Odoo's "Full Stack Developer" in Belgium and in
// another country), from two origins it is one ad posted twice.
const origin = (job) => `${job.source}|${job.sourceName || ''}`

// Short record of a job that didn't make it, shown under "Show filtered out".
const dropped = (job, reason) => ({
  id: job.id,
  title: job.title,
  company: job.company,
  location: job.location,
  sourceName: job.sourceName,
  url: job.url,
  reason
})

// Pure filter + rank step, separated from fetching so it can be unit tested.
export function processJobs(rawJobs, profile, statuses = {}) {
  const stats = { fetched: rawJobs.length, duplicates: 0, language: 0, irrelevant: 0, location: 0, hidden: 0, excluded: 0, kept: 0 }
  const removed = []
  const hiddenJobs = Object.values(statuses).filter((s) => s.status === 'hidden' && s.job).map((s) => s.job)
  const hiddenByKey = new Map(hiddenJobs.map((j) => [dedupeKey(j), j]))

  // Collapse duplicates across sources, keeping the copy with the fullest ad
  // text (company pages beat Jooble's short previews).
  const groups = new Map() // dedupeKey -> jobs from different origins
  const seenIds = new Set()
  const unique = []
  for (const job of rawJobs) {
    if (!job.title || !job.url) continue
    if (seenIds.has(job.id)) { stats.duplicates++; continue }
    seenIds.add(job.id)
    const key = dedupeKey(job)
    const group = groups.get(key) || []
    const twin = group.find((j) => origin(j) !== origin(job))
    if (twin && !group.some((j) => origin(j) === origin(job))) {
      stats.duplicates++
      const keepNew = (job.description || '').length > (twin.description || '').length
      removed.push(dropped(keepNew ? twin : job, `Duplicate of the ${(keepNew ? job : twin).sourceName} ad`))
      if (keepNew) unique[unique.indexOf(twin)] = job
      group[group.indexOf(twin)] = keepNew ? job : twin
      continue
    }
    group.push(job)
    groups.set(key, group)
    unique.push(job)
  }

  const kept = []
  for (const job of unique) {
    const hiddenTwin = hiddenByKey.get(dedupeKey(job))
    if (statuses[job.id]?.status === 'hidden' || (hiddenTwin && origin(hiddenTwin) !== origin(job))) {
      stats.hidden++
      removed.push(dropped(job, 'Hidden by you'))
      continue
    }

    const lang = checkLanguage(job.title, job.description)
    if (!lang.english) { stats.language++; removed.push(dropped(job, 'Not in English')); continue }
    if (lang.requiresOtherLanguage) { stats.language++; removed.push(dropped(job, 'Needs Dutch, French or German')); continue }

    const scored = scoreJob(job, profile)
    if (scored.excludedBy) { stats.excluded++; removed.push(dropped(job, `Exclude word "${scored.excludedBy}" in title`)); continue }
    if (!matchesRole(job, profile.roles) && scored.matchedSkills.length < 2) {
      stats.irrelevant++
      removed.push(dropped(job, 'Off-topic: title matches none of your roles'))
      continue
    }
    if (scored.tier === 'remote' && !profile.includeRemote) { stats.location++; removed.push(dropped(job, 'Remote (turned off in Profile)')); continue }
    if (scored.tier === 'other' && !profile.includeOtherCountries) { stats.location++; removed.push(dropped(job, 'Outside Belgium')); continue }

    kept.push({ ...job, ...scored, languageNote: lang.otherLanguageOptional ? 'Dutch/French mentioned as a plus' : '' })
  }
  kept.sort(compareJobs)
  stats.kept = kept.length
  return { jobs: kept, stats, removed }
}

export async function runScan(store, { now = Date.now(), codeVersion = CODE_VERSION } = {}) {
  const { profile, statuses } = store.get()
  const cache = cacheForVersion(store.get().sourceCache, codeVersion)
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
        const { jobs, warnings, cached, report } = await fetchSource(source, profile, cache, now)
        perSource[source.id] = { status: cached ? 'cached' : 'ok', count: jobs.length, warnings, ...(report && { report }) }
        raw.push(...jobs)
        errors.push(...warnings)
      } catch (err) {
        perSource[source.id] = { status: 'error', error: err.message }
        errors.push(`${source.name}: ${err.message}`)
      }
    })
  )

  const { jobs, stats, removed } = processJobs(raw, profile, statuses)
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
    data.lastScan = { at: nowIso, stats, perSource, errors, removed }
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
