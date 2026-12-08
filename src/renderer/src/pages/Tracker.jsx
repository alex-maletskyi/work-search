import { useState } from 'react'
import { TIER_LABEL, timeAgo } from '../components/format.js'

const TABS = [
  { id: 'saved', label: 'Saved' },
  { id: 'applied', label: 'Applied' },
  { id: 'hidden', label: 'Hidden' }
]

export default function Tracker({ items, onChange }) {
  const [tab, setTab] = useState('saved')
  const list = items.filter((i) => i.status === tab)

  const setStatus = async (item, status) => {
    await window.api.setStatus({ id: item.id, status })
    onChange()
  }

  return (
    <div className="tracker-page">
      <header className="page-head">
        <div>
          <h1>Tracker</h1>
          <div className="muted small">Jobs you saved, applied to or hid. Hidden jobs never show up in Search again.</div>
        </div>
      </header>

      <div className="segmented tabs">
        {TABS.map((t) => (
          <button key={t.id} className={tab === t.id ? 'on' : ''} onClick={() => setTab(t.id)}>
            {t.label} <span className="count">{items.filter((i) => i.status === t.id).length}</span>
          </button>
        ))}
      </div>

      <div className="tracker-list">
        {list.map((item) => (
          <TrackerRow key={item.id} item={item} tab={tab} onStatus={setStatus} />
        ))}
        {!list.length && <div className="empty">Nothing here yet.</div>}
      </div>
    </div>
  )
}

function TrackerRow({ item, tab, onStatus }) {
  const job = item.job || {}
  const [note, setNote] = useState(item.note || '')

  return (
    <div className="tracker-row">
      <div className="tracker-info">
        <div className="job-title">{job.title}</div>
        <div className="job-meta">
          <span>{job.company}</span>
          {job.tier && <span className={`tier tier-${job.tier}`}>{TIER_LABEL[job.tier]}</span>}
          <span className="muted">{job.location}</span>
        </div>
        <div className="muted small">
          {job.sourceName} · {tab === 'applied' && item.appliedAt ? `applied ${timeAgo(item.appliedAt)}` : `updated ${timeAgo(item.updatedAt)}`}
          {typeof job.score === 'number' && ` · score ${job.score}`}
        </div>
        {tab !== 'hidden' && (
          <input
            className="note"
            placeholder="Add a note (contact, next step, interview date…)"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            onBlur={() => note !== (item.note || '') && window.api.setNote({ id: item.id, note })}
          />
        )}
      </div>
      <div className="tracker-actions">
        {job.url && (
          <button className="btn" onClick={() => window.api.openExternal(job.url)}>
            Open ↗
          </button>
        )}
        {tab === 'saved' && (
          <button className="btn primary" onClick={() => onStatus(item, 'applied')}>
            Mark applied
          </button>
        )}
        {tab === 'applied' && (
          <button className="btn" onClick={() => onStatus(item, 'saved')}>
            Back to saved
          </button>
        )}
        {tab === 'hidden' ? (
          <button className="btn" onClick={() => onStatus(item, null)}>
            Unhide
          </button>
        ) : (
          <button className="btn danger" onClick={() => onStatus(item, 'hidden')}>
            Hide
          </button>
        )}
      </div>
    </div>
  )
}
