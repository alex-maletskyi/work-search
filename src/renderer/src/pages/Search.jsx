import { useEffect, useMemo, useState } from 'react'
import JobCard from '../components/JobCard.jsx'
import JobDetail from '../components/JobDetail.jsx'
import { timeAgo } from '../components/format.js'

const TIER_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'brussels', label: 'Brussels' },
  { id: 'belgium', label: 'Belgium' },
  { id: 'remote', label: 'Remote' }
]

// Group detailed reasons ("Exclude word \"senior\" in title") for the dropdown.
const reasonGroup = (reason) =>
  reason.startsWith('Exclude word') ? 'Exclude word in title' : reason.startsWith('Duplicate') ? 'Duplicate' : reason

// One line per company page in the scan summary.
function companyLine(c) {
  if (!c.ok) return `${c.name}: failed (${c.error})`
  const isWebsite = c.via?.startsWith('Website')
  const parts = [`${c.name}: ${c.via}${c.cached ? ', cached' : ''}`]
  if (isWebsite) {
    if (c.found != null) parts.push(`${c.found} ads found`)
    parts.push(`${c.read} match your keywords`)
  } else {
    parts.push(`${c.read} ads`)
  }
  if (c.unread) parts.push(`${c.unread} with text not read`)
  return parts.join(' · ')
}

const SOURCE_STATUS = {
  ok: (s) => `${s.count} found`,
  cached: (s) => `${s.count} (cached)`,
  'missing-key': () => 'needs API key',
  error: () => 'failed'
}

export default function Search({ profile, onTrackerChange, goToProfile }) {
  const [results, setResults] = useState({ jobs: [], lastScan: null })
  const [sources, setSources] = useState([])
  const [scanning, setScanning] = useState(false)
  const [error, setError] = useState('')
  const [selectedId, setSelectedId] = useState(null)
  const [filters, setFilters] = useState({ text: '', tier: 'all', minScore: 0, onlyNew: false, hideTracked: false })
  const [showRemoved, setShowRemoved] = useState(false)
  const [removedReason, setRemovedReason] = useState('all')

  useEffect(() => {
    window.api.getResults().then(setResults)
    window.api.listSources().then(setSources)
  }, [profile])

  const scan = async () => {
    setScanning(true)
    setError('')
    try {
      setResults(await window.api.scan())
    } catch (e) {
      setError(e.message)
    } finally {
      setScanning(false)
    }
  }

  // Every filter except the location tabs; the tabs' counts are based on this.
  const filtered = useMemo(() => {
    const text = filters.text.trim().toLowerCase()
    return results.jobs.filter(
      (j) =>
        j.score >= filters.minScore &&
        (!filters.onlyNew || j.isNew) &&
        (!filters.hideTracked || j.status === 'new') &&
        (!text || `${j.title} ${j.company} ${j.location}`.toLowerCase().includes(text))
    )
  }, [results.jobs, filters])

  const visible = useMemo(
    () => filtered.filter((j) => filters.tier === 'all' || j.tier === filters.tier),
    [filtered, filters.tier]
  )

  const tierCounts = useMemo(() => {
    const c = { all: filtered.length }
    for (const j of filtered) c[j.tier] = (c[j.tier] || 0) + 1
    return c
  }, [filtered])

  // Jobs the last scan dropped, with the reason, for "Show filtered out".
  const removed = results.lastScan?.removed || []
  const removedReasons = useMemo(() => {
    const c = {}
    for (const r of removed) c[reasonGroup(r.reason)] = (c[reasonGroup(r.reason)] || 0) + 1
    return Object.entries(c).sort((a, b) => b[1] - a[1])
  }, [removed])
  const removedVisible = useMemo(() => {
    const text = filters.text.trim().toLowerCase()
    return removed.filter(
      (r) =>
        (removedReason === 'all' || reasonGroup(r.reason) === removedReason) &&
        (!text || `${r.title} ${r.company} ${r.location}`.toLowerCase().includes(text))
    )
  }, [removed, removedReason, filters.text])

  const selected = results.jobs.find((j) => j.id === selectedId)

  const setStatus = async (job, status) => {
    await window.api.setStatus({ id: job.id, status, job })
    if (status === 'hidden') {
      setResults((r) => ({ ...r, jobs: r.jobs.filter((j) => j.id !== job.id) }))
      setSelectedId(null)
    } else {
      setResults((r) => ({ ...r, jobs: r.jobs.map((j) => (j.id === job.id ? { ...j, status: status || 'new' } : j)) }))
    }
    onTrackerChange()
  }

  const setFilter = (patch) => setFilters((f) => ({ ...f, ...patch }))
  const last = results.lastScan
  const missingKeys = sources.filter((s) => s.enabled && !s.configured)
  const profileEmpty = !profile.skills.length || !profile.roles.length

  return (
    <div className={`search-page ${selected ? 'with-detail' : ''}`}>
      <div className="search-main">
        <header className="page-head">
          <div>
            <h1>Search</h1>
            <div className="muted small">
              {last
                ? `Last scan ${timeAgo(last.at)} at ${new Date(last.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })} · ${
                    visible.length === results.jobs.length
                      ? `${results.jobs.length} matches`
                      : `showing ${visible.length} of ${results.jobs.length} matches`
                  } from ${last.stats.fetched} ads`
                : 'No scan yet'}
            </div>
          </div>
          <button className="btn primary big" onClick={scan} disabled={scanning || profileEmpty}>
            {scanning ? 'Scanning…' : 'Scan now'}
          </button>
        </header>

        {profileEmpty && (
          <div className="notice">
            Add your skills and the roles you want first. <button className="link" onClick={goToProfile}>Open Profile</button>
          </div>
        )}
        {missingKeys.length > 0 && !profileEmpty && (
          <div className="notice subtle">
            {missingKeys.map((s) => s.name).join(' and ')} {missingKeys.length > 1 ? 'are' : 'is'} skipped until you add a free API key.{' '}
            <button className="link" onClick={goToProfile}>Add keys</button>
          </div>
        )}
        {error && <div className="notice error">Scan failed: {error}</div>}
        {last?.errors?.length > 0 && <div className="notice error">{last.errors.join(' · ')}</div>}

        {last && (
          <div className="source-row">
            {Object.entries(last.perSource).map(([id, s]) => (
              <span key={id} className={`source-pill ${s.status}`}>
                {sources.find((x) => x.id === id)?.name || id}: {SOURCE_STATUS[s.status]?.(s)}
              </span>
            ))}
            <span className="muted small">
              Filtered out: {last.stats.language} non-English, {last.stats.irrelevant} off-topic, {last.stats.location} location,{' '}
              {last.stats.excluded ?? 0} excluded, {last.stats.hidden} hidden, {last.stats.duplicates} duplicates
            </span>
            {removed.length > 0 && (
              <button className={`btn small-btn ${showRemoved ? 'active' : ''}`} onClick={() => setShowRemoved((v) => !v)}>
                {showRemoved ? 'Back to matches' : `Show filtered out (${removed.length})`}
              </button>
            )}
          </div>
        )}
        {last?.perSource?.companies?.report?.length > 0 && (
          <details className="company-report">
            <summary>Company pages ({last.perSource.companies.report.length})</summary>
            <ul>
              {last.perSource.companies.report.map((c) => (
                <li key={c.name} className={c.ok ? '' : 'failed'}>
                  {companyLine(c)}
                </li>
              ))}
            </ul>
          </details>
        )}

        <div className="filters">
          <input
            className="search-input"
            placeholder="Filter by title, company or city"
            value={filters.text}
            onChange={(e) => setFilter({ text: e.target.value })}
          />
          <div className="segmented">
            {TIER_FILTERS.map((t) => (
              <button key={t.id} className={filters.tier === t.id ? 'on' : ''} onClick={() => setFilter({ tier: t.id })}>
                {t.label} <span className="count">{tierCounts[t.id] || 0}</span>
              </button>
            ))}
          </div>
          <label className="range">
            Min score {filters.minScore}
            <input
              type="range"
              min="0"
              max="90"
              step="10"
              value={filters.minScore}
              onChange={(e) => setFilter({ minScore: Number(e.target.value) })}
            />
          </label>
          <label className="check">
            <input type="checkbox" checked={filters.onlyNew} onChange={(e) => setFilter({ onlyNew: e.target.checked })} />
            New only
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={filters.hideTracked}
              onChange={(e) => setFilter({ hideTracked: e.target.checked })}
            />
            Hide saved/applied
          </label>
        </div>

        {showRemoved && (
          <div className="removed-panel">
            <div className="removed-head">
              <strong>Filtered out in the last scan</strong>
              <select value={removedReason} onChange={(e) => setRemovedReason(e.target.value)}>
                <option value="all">All reasons ({removed.length})</option>
                {removedReasons.map(([reason, n]) => (
                  <option key={reason} value={reason}>
                    {reason} ({n})
                  </option>
                ))}
              </select>
              <span className="muted small">The filter box above works here too.</span>
            </div>
            {removedVisible.slice(0, 300).map((r) => (
              <div key={`${r.id}-${r.reason}`} className="removed-row">
                <div className="removed-info">
                  <div className="job-title small-title">{r.title}</div>
                  <div className="muted small">
                    {r.company || 'Unknown company'} · {r.location || 'no location'} · {r.sourceName}
                  </div>
                </div>
                <span className="chip reason">{r.reason}</span>
                <button className="btn" onClick={() => window.api.openExternal(r.url)}>
                  Open ↗
                </button>
              </div>
            ))}
            {!removedVisible.length && <div className="empty">Nothing filtered out matches.</div>}
          </div>
        )}

        <div className="job-list" style={showRemoved ? { display: 'none' } : undefined}>
          {visible.map((job) => (
            <JobCard key={job.id} job={job} selected={job.id === selectedId} onSelect={() => setSelectedId(job.id)} />
          ))}
          {!visible.length && (
            <div className="empty">
              {results.jobs.length ? 'No jobs match these filters.' : last ? 'No matches in the last scan.' : 'Press "Scan now" to find jobs.'}
            </div>
          )}
        </div>
      </div>
      {selected && <JobDetail job={selected} onStatus={setStatus} onClose={() => setSelectedId(null)} />}
    </div>
  )
}
