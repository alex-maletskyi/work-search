import { TIER_LABEL, timeAgo, scoreClass } from './format.js'

export default function JobCard({ job, selected, onSelect }) {
  return (
    <button className={`job-card ${selected ? 'selected' : ''}`} onClick={onSelect}>
      <div className="job-card-top">
        <div className="job-title">
          {job.title}
          {job.isNew && <span className="pill new">New</span>}
          {job.status === 'saved' && <span className="pill saved">Saved</span>}
          {job.status === 'applied' && <span className="pill applied">Applied</span>}
          {job.experience && (
            <span className="pill years" title={`Asks for ${job.experience.label.replace('yrs', 'years')} of experience`}>
              {job.experience.label}
            </span>
          )}
          {job.unread && <span className="pill unread" title="The ad's text couldn't be read. Open the link.">Text not read</span>}
        </div>
        <div className={scoreClass(job.score)} title="Match score">
          {job.score}
        </div>
      </div>
      <div className="job-meta">
        <span>{job.company || 'Unknown company'}</span>
        <span className={`tier tier-${job.tier}`}>{TIER_LABEL[job.tier]}</span>
        <span className="muted">{job.location}</span>
      </div>
      {job.matchedSkills.length > 0 && (
        <div className="chips">
          {job.matchedSkills.map((s) => (
            <span key={s} className="chip match">
              {s}
            </span>
          ))}
        </div>
      )}
      <div className="job-foot muted">
        {job.sourceName} · {timeAgo(job.postedAt)}
      </div>
    </button>
  )
}
