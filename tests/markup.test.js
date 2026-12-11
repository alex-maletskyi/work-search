import { describe, it, expect } from 'vitest'
import { pageTitle, textLocation } from '../src/main/markup.js'

describe('pageTitle', () => {
  const deloitte = '<head><title>IAM / PAM Engineer - - 12005 - Deloitte</title><meta property="og:title" content="IAM / PAM Engineer"></head><body><h1><a href="/">Deloitte Home Page</a></h1><h2>IAM / PAM Engineer</h2></body>'

  it('skips logo headings', () => {
    expect(pageTitle(deloitte)).toBe('IAM / PAM Engineer')
  })

  it('keeps the main heading when it is the job title (Odoo)', () => {
    expect(pageTitle('<title>Jobs | Odoo</title><header><h1>Odoo</h1></header><main><h1>Full Stack Developer</h1></main>')).toBe('Full Stack Developer')
  })

  it('picks the heading that matches the job list title, even when the list adds extra words', () => {
    const html = '<h1>Join our team</h1><h2>React Developer</h2>'
    expect(pageTitle(html, 'React Developer Brussels Permanent')).toBe('React Developer')
    expect(pageTitle('<h1>Welcome</h1>', 'Frontend Developer')).toBe('Frontend Developer')
  })

  it('reads og:title with its attributes in either order', () => {
    expect(pageTitle('<meta content="Web Developer" property="og:title"><h1>Acme logo</h1>')).toBe('Web Developer')
  })
})

describe('textLocation', () => {
  it('reads "Label: value" and label + value on the next line', () => {
    expect(textLocation('<p>Location: Brussels, Belgium</p>')).toBe('Brussels, Belgium')
    expect(textLocation('<dl><dt>Primary Location</dt><dd>Zaventem</dd></dl>')).toBe('Zaventem')
    expect(textLocation('<div><span>Standplaats:</span></div><div>Gent</div>')).toBe('Gent')
  })

  it('ignores sentences that only mention a location', () => {
    expect(textLocation('<p>Locations across Europe are growing fast and we hire everywhere</p>')).toBe('')
  })
})
