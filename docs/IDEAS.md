# Ideas & decisions

## Decided
- **No LinkedIn / Indeed scraping**: their terms forbid it. Refused in the app.
- **No AI or token usage**: plain keyword matching only.
- **Adzuna dropped**: free tier is now 25 trial calls, then paid.
- **Job platform feeds before scraping**: more reliable, full ad text, no limits.
- **No anti-bot bypass tools** (e.g. Scrapling): getting around a site's bot protection breaks its rules.
- **Profile saves with the button** (no autosave).
- **Exclude words** remove a job only when the word is in the title.
- **Website reader built ourselves**, not with Crawlee: small need, no extra packages, Electron already has a browser.
- **Universal reader**: read the JSON a careers page loads itself instead of site-by-site code. Built on a separate branch so main stays safe.
- **SuccessFactors**: no standard public feed, so it goes through the generic reader.
- **Unreadable ads**: kept as title + link ("Text not read") instead of dropped. No skill score or language check for those.
- **Branches**: new work goes on its own branch; one pull request into main once tested.
- **Working rule**: every code change is confirmed with Alex first.

## Open
- **Keyword search in the Search tab**: search by any keyword or title (e.g. "business"), separate from profile matches. Details to discuss.
- **AI page reading as a last fallback**: parked, conflicts with the no-AI rule.
