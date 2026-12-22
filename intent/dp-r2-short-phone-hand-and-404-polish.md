# Dark Phaedrus R2 Polish: Short-Phone Hand Visibility, Real 404s, Battlefield Icons & Deck-Builder Filters

## Context
Blind live review **Dark Phaedrus R2** scored **Maelstrom v0.9.4 live** at **6/10 (NOT READY TO FREEZE)**. Desktop and `390×844` duels finish cleanly with 0 console errors and set-gallery filters persist, but real players hit a P0 blocker on short phones and three P1 issues.

## Required Outcomes (Minimal, Surgical Pass)

### P0 — Hand MUST be visible and playable on short phones
- During the main phase (and combat/response windows), on **`320×568`** (currently `0/86px` visible, `scrollHeight == innerHeight`) and **`390×664`** (currently `49/86px` visible), **every hand card's name and cost must be clearly visible and tappable** without getting trapped off-screen.
- Reclaim vertical space from empty battlefield rows / decision chrome first, or allow vertical page scrolling cleanly, and verify with real Playwright measurements at `320×568`, `390×664`, `390×844`, and `1440×900`.

### P1 — Real HTTP 404s + Bad Table Code Notice
- Unknown routes and missing files (`/nope-xyz`, `/sets/nope`, `/how-to-play/nope`, `/assets/nope.js`, `/nope.png`, `/.env`, `/sitemap.xml`) currently return `200 text/html` (soft 404 shell). Return **real HTTP `404`** while preserving the styled `"Lost in the wilds"` HTML page for browser routes (keeping API `/api/*` returning appropriate JSON error codes).
- Opening `/?table=ZZZZZZ` (invalid/unknown table code) must show a clear `"table not found"` state rather than silently dumping the user onto the home page.

### P1 — Battlefield Status Icons Clear of Card Names
- At `390px` and `320px`, battlefield status icons currently overprint the leading letters of long card names (e.g. `"ubicon Tribune"`, `"hirteenth"`). Reposition/reserve space so full card names remain readable without icon overlap at `320px` and `390px`.

### P1 — Deck-Builder Filters & View Persist Across Reload
- In the deck builder, active filters and view mode (e.g. Deck + List + Red) currently reset to All + Gallery + All colors on reload. Persist them via URL params or `sessionStorage` so reload restores the exact filtered view.

### P2 — Quick High-Value Polish (Same Pass)
- Fix duel record grammar: `"You declines to block."` → `"You decline to block."`.
- Raise contrast on the first color-filter button (`.set-schools > button:nth-child(1)`, phone Light) from `4.16:1` to `>= 4.5:1`.
- Bring undersized interactive tap targets on guide, set, and legal pages to `>= 44×44px` on mobile (header home sigil, guide chapters/search/back-to-top/CTA, set prev/next/copy/card-data/print/clear-filters/examples, legal header links). Keep `0px` horizontal overflow across `320/390/1440`.
- Keep the turn number visible in the turn label at `390px` (don't truncate away the number), keep the home sigil visible at `320px`, and make the phone response-window stack list comfortable to read (more than ~1.3 rows visible).
- Where a non-obvious action appears twice (e.g. identical `"Play Cisalpine Ford"` rows), distinguish them clearly if trivial.
- Note any pricing honestly if the custom-set sign-in gate hides the `$15` price mentioned in Terms/Privacy.

## Verification & Delivery
- Fresh isolated review before merge & live deploy to `https://maelstrom.mistystep.io`.
- Bump version cleanly, verify live on `320×568`, `390×664`, `390×844`, and `1440×900` in Light and Dark OS themes (including a real solo duel reaching main phase to prove hand visibility + real `curl -I` HTTP 404 checks + 0 console/page errors).
