# Progress

_Last updated: 9 Dec 2026_

## Done
- **v1 app**: Electron + React + Vite. Three pages: Search, Tracker, Profile. Local JSON storage, no AI.
- **Ranking**: Brussels → Belgium → remote, then skill match. Junior bonus, senior / 5+ years penalty.
- **English-only filter**: drops ads in Dutch/French and English ads that require NL/FR.
- **Sources**: Jooble (Belgian key), Company pages, Arbeitnow, Remotive.
- **Company pages**: Greenhouse, Lever, Ashby, Recruitee, Workable, SmartRecruiters, Personio, Teamtailor. Any other site via the website reader.
- **Website reader**: sitemap.xml → careers page + next pages (max 10) → hidden browser window for JavaScript sites. Opens only ad links matching your keywords. robots.txt wildcard bug fixed.
- **Fixes**: Electron install on npm 12, 0 audit warnings, Jooble 403, Add buttons for tags, exclude words remove jobs by title.

## In progress
- Website reader: waiting for a real test on odoo.com.

## Next
- Keyword search in the Search tab (to discuss in detail).

## Known issues
- Jooble only returns a short preview of each ad.
