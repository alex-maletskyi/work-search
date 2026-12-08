import { useState } from 'react'
import { parseCareersUrl, ATS_NAMES } from '../../../shared/ats.js'

// Companies whose career pages are scanned directly. Paste the link of their
// jobs page; the platform (Greenhouse, Lever, Ashby, Recruitee) is detected.
export default function CompanyList({ value, onChange }) {
  const [url, setUrl] = useState('')
  const [name, setName] = useState('')
  const [error, setError] = useState('')

  const add = () => {
    const parsed = parseCareersUrl(url)
    if (!parsed) {
      setError('Paste a jobs page link from Greenhouse, Lever, Ashby or Recruitee (e.g. https://jobs.lever.co/company).')
      return
    }
    if (value.some((c) => { const p = parseCareersUrl(c.url); return p && p.ats === parsed.ats && p.slug.toLowerCase() === parsed.slug.toLowerCase() })) {
      setError('That company is already in the list.')
      return
    }
    const fallback = parsed.slug.replace(/[-_]/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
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
          placeholder="Careers page link, e.g. https://jobs.lever.co/company"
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
        Tip: open a company's "Careers" page and click a job. If the link contains greenhouse.io, lever.co, ashbyhq.com or recruitee.com, it works here.
      </div>
    </div>
  )
}
