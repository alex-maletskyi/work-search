import { useState } from 'react'
import { parseCareersUrl, isBlockedSite, ATS_NAMES } from '../../../shared/ats.js'

// Companies whose career pages are scanned directly. Paste the link of their
// jobs page: known job platforms are detected and read through their feed,
// any other site is read page by page.
export default function CompanyList({ value, onChange }) {
  const [url, setUrl] = useState('')
  const [name, setName] = useState('')
  const [error, setError] = useState('')

  const add = () => {
    const parsed = parseCareersUrl(url)
    if (!parsed) {
      setError(
        isBlockedSite(url)
          ? "Job boards like LinkedIn and Indeed don't allow automated reading. Add the company's own careers page instead."
          : 'Paste the full link of the careers page, starting with https://'
      )
      return
    }
    const same = (p) =>
      p && p.ats === parsed.ats && (parsed.ats === 'web' ? p.url === parsed.url : p.slug.toLowerCase() === parsed.slug.toLowerCase())
    if (value.some((c) => same(parseCareersUrl(c.url)))) {
      setError('That company is already in the list.')
      return
    }
    const base = parsed.ats === 'web' ? parsed.slug.split('.').slice(-2, -1)[0] || parsed.slug : parsed.slug
    const fallback = base.replace(/[-_]/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
    onChange([...value, { name: name.trim() || fallback, url: url.trim() }])
    setUrl('')
    setName('')
    setError('')
  }

  return (
    <div className="companies">
      {value.map((c) => {
        const parsed = parseCareersUrl(c.url)
        return (
          <div key={c.url} className="company-row">
            <strong>{c.name}</strong>
            <span className="chip">{parsed ? ATS_NAMES[parsed.ats] : 'Unknown'}</span>
            <span className="muted small company-url">{c.url}</span>
            <button className="icon-btn small-x" aria-label={`Remove ${c.name}`} onClick={() => onChange(value.filter((x) => x !== c))}>
              ×
            </button>
          </div>
        )
      })}
      <div className="key-row">
        <input
          placeholder="Careers page link, e.g. https://www.odoo.com/jobs"
          value={url}
          onChange={(e) => { setUrl(e.target.value); setError('') }}
          onKeyDown={(e) => e.key === 'Enter' && add()}
        />
        <input className="company-name" placeholder="Name (optional)" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} />
        <button className="btn" onClick={add} disabled={!url.trim()}>
          Add
        </button>
      </div>
      {error && <div className="field-error">{error}</div>}
      <div className="muted small">
        Paste the page that lists a company's open jobs. Greenhouse, Lever, Ashby, Recruitee, Workable, SmartRecruiters,
        Personio and Teamtailor are read directly. Other sites (like Odoo) are read by following the job links on the page,
        up to 40 ads, refreshed every 12 hours.
      </div>
    </div>
  )
}
