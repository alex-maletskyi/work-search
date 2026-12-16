import { TIER_LABEL, timeAgo, scoreClass } from './format.js'

export default function JobDetail({ job, onStatus, onClose }) {
  return (
    <aside className="detail">
      <div className="detail-head">
        <div>
          <h2>{job.title}</h2>
          <div className="job-meta">
            <span>{job.company || 'Unknown company'}</span>
            <span className={`tier tier-${job.tier}`}>{TIER_LABEL[job.tier]}</span>
            <span className="muted">{job.location}</span>
          </div>
        </div>
        <button className="icon-btn" onClick={onClose} aria-label="Close">
          ×
        </button>
      </div>

      <div className="detail-actions">
        <button className="btn primary" onClick={() => window.api.openExternal(job.url)}>
          Open ad ↗
        </button>
        <button
          className={`btn ${job.status === 'saved' ? 'active' : ''}`}
          onClick={() => onStatus(job, job.status === 'saved' ? null : 'saved')}
        >
          {job.status === 'saved' ? '★ Saved' : '☆ Save'}
        </button>
        <button
          className={`btn ${job.status === 'applied' ? 'active' : ''}`}
          onClick={() => onStatus(job, job.status === 'applied' ? 'saved' : 'applied')}
        >
          {job.status === 'applied' ? '✓ Applied' : 'Mark applied'}
        </button>
        <button className="btn danger" onClick={() => onStatus(job, 'hidden')}>
          Hide
        </button>
      </div>

      <div className="detail-score">
        <div className={scoreClass(job.score)}>{job.score}</div>
        <div>
          <div className="small-label">Why this score</div>
          <ul className="reasons">
            <li>
              {job.matchedSkills.length} of {job.matchedSkills.length + job.missingSkills.length} skills mentioned
            </li>
            {/* The score's own "Asks for 5+ years" line already covers it. */}
            {job.experience && !job.reasons.some((r) => r.startsWith('Asks for')) && (
              <li>
                {job.experience.label === 'No exp.'
                  ? 'Says no experience is needed'
                  : `Asks for ${job.experience.label.replace('yrs', 'years')} of experience`}
              </li>
            )}
            {job.reasons.map((r) => (
              <li key={r}>{r}</li>
            ))}
            {job.languageNote && <li>{job.languageNote}</li>}
          </ul>
        </div>
      </div>

      <div className="chips">
        {job.matchedSkills.map((s) => (
          <span key={s} className="chip match">
            ✓ {s}
          </span>
        ))}
        {job.missingSkills.map((s) => (
          <span key={s} className="chip missing">
            {s}
          </span>
        ))}
      </div>

      <div className="small-label">
        {job.sourceName} · posted {timeAgo(job.postedAt)} {job.salary && `· ${job.salary}`}
      </div>
      {!(job.unread && !job.description) && (
        <div className="description">{job.description || 'No description provided. Open the ad to read it.'}</div>
      )}
      {job.unread && (
        <p className="notice subtle small">
          The app couldn't read this ad's text, only its title and link. Open the ad to read it, and check its language
          requirements yourself.
        </p>
      )}
      {(job.source === 'jooble' || job.source === 'englishjobs') && (
        <p className="muted small">{job.sourceName} only shares a short preview. Open the ad for the full text.</p>
      )}
    </aside>
  )
}
