import { useState } from 'react'

// Type a value and press Enter or comma to add it as a tag.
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
      <div className="tag-input">
        {value.map((tag) => (
          <span key={tag} className="tag">
            {tag}
            <button aria-label={`Remove ${tag}`} onClick={() => onChange(value.filter((v) => v !== tag))}>
              ×
            </button>
          </span>
        ))}
        <input
          value={draft}
          placeholder={value.length ? '' : placeholder}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if ((e.key === 'Enter' || e.key === ',') && draft.trim()) {
              e.preventDefault()
              add(draft)
            } else if (e.key === 'Backspace' && !draft && value.length) {
              onChange(value.slice(0, -1))
            }
          }}
          onBlur={() => draft.trim() && add(draft)}
        />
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
