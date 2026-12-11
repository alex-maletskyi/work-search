# Ideas & decisions

> **Reminder (parked 10 Dec): "All ads" search.** Keep every ad title + link a scan sees, not only profile matches. Search bar gets a **My matches / All ads** switch, so e.g. "SAP" finds any ad. A **Read this ad** button fetches the full text on demand. Optional: also ask Jooble for the typed word (1 of 100 daily calls). Trade-offs: only your companies + sources, link filters still apply, no score or language check until opened.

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
- **Workflow**: discuss first, Alex decides. Each major change: GitHub issue (simple words, what / why / how to test) → own branch `feature/…`, `fix/…` or `docs/…` → PR "Closes #N" → GitHub Project Todo → In progress → In review → Done. main changes only when Alex approves a merge. Dropped branch: issue closed as not planned, with the reason.
- **Working rule**: every code change is confirmed with Alex first.

## Open
- **AI page reading as a last fallback**: parked, conflicts with the no-AI rule.
