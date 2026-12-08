import { useState } from 'react'

// Type a value, then click Add (or press Enter) to add it as a tag.
// Several values can be added at once, separated by commas.
export default function TagInput({ value, onChange, placeholder, suggestions = [] }) {
  const [draft, setDraft] = useState('')

  const add = (raw) => {
    const items = raw.split(',').map((s) => s.trim()).filter(Boolean)
    const next = [...value]
    for (const item of items) {
      if (!next.some((v) => v.toLowerCase() === item.toLowerCase())) next.push(item)
    }
    onChange(next)
    setDraft('')
  }

  const unused = suggestions.filter((s) => !value.some((v) => v.toLowerCase() === s.toLowerCase()))

  return (
    <div>
      {value.length > 0 && (
        <div className="tag-list">
          {value.map((tag) => (
            <span key={tag} className="tag">
              {tag}
              <button aria-label={`Remove ${tag}`} onClick={() => onChange(value.filter((v) => v !== tag))}>
                ×
              </button>
            </span>
          ))}
        </div>
      )}
      <div className="tag-add">
        <input
          value={draft}
          placeholder={placeholder}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && draft.trim()) {
              e.preventDefault()
              add(draft)
            }
          }}
        />
        <button className="btn" onClick={() => add(draft)} disabled={!draft.trim()}>
          Add
        </button>
      </div>
      {unused.length > 0 && (
        <div className="suggestions">
          {unused.map((s) => (
            <button key={s} className="suggestion" onClick={() => add(s)}>
              + {s}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
