import { describe, it, expect } from 'vitest'
import { checkLanguage, detectLanguage } from '../src/main/language.js'

describe('detectLanguage', () => {
  it('detects English, Dutch and French ads', () => {
    expect(detectLanguage('We are looking for a developer to join our team and work with React.').lang).toBe('en')
    expect(detectLanguage('Wij zoeken een ontwikkelaar voor ons team. Je hebt ervaring met React en de functie is in Gent.').lang).toBe('nl')
    expect(detectLanguage("Nous recherchons un développeur pour notre équipe. Vous avez une expérience avec React dans le poste.").lang).toBe('fr')
  })
})

describe('checkLanguage', () => {
  it('drops English ads that require Dutch or French', () => {
    const r = checkLanguage('Front-end Developer', 'You will build our app with the team. Fluent in Dutch and English is required.')
    expect(r.english).toBe(true)
    expect(r.requiresOtherLanguage).toBe(true)
  })

  it('drops bilingual FR/NL ads', () => {
    expect(checkLanguage('Junior Developer (FR/NL)', 'You will work with our team on the web app.').requiresOtherLanguage).toBe(true)
  })

  it('keeps ads where Dutch is only a plus', () => {
    const r = checkLanguage('Junior React Developer', 'You will work with the team in English. Knowledge of Dutch is a plus.')
    expect(r.requiresOtherLanguage).toBe(false)
    expect(r.otherLanguageOptional).toBe(true)
  })

  it('still sees a required language when another one is "a plus" in the same sentence', () => {
    expect(checkLanguage('Dev', 'Fluent in English and Dutch, knowledge of French is a plus.').requiresOtherLanguage).toBe(true)
    expect(checkLanguage('Dev', 'Fluent in English and Dutch; knowledge of French is a plus.').requiresOtherLanguage).toBe(true)
    expect(checkLanguage('Dev', 'English is required, Dutch is a plus.').requiresOtherLanguage).toBe(false)
    expect(checkLanguage('Dev', 'Excellent English, Dutch would be an asset.').requiresOtherLanguage).toBe(false)
  })

  it('drops ads written in Dutch', () => {
    expect(checkLanguage('Frontend ontwikkelaar', 'Wij zoeken een collega voor ons team. Je hebt ervaring met de tools van het bedrijf.').english).toBe(false)
  })
})
