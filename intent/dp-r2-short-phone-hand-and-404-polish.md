# Short phones, missing routes and saved views

1. Keep every hand name and cost visible and tappable in main, combat and response windows, including at 320×568 and 390×664. Reclaim vertical space from empty battlefield rows / decision chrome first, or allow vertical page scrolling cleanly, and verify with real Playwright measurements at `320×568`, `390×664`, `390×844`, and `1440×900`.
2. Unknown routes and missing files (`/nope-xyz`, `/sets/nope`, `/how-to-play/nope`, `/assets/nope.js`, `/nope.png`, `/.env`, `/sitemap.xml`) must return **real HTTP `404`** while preserving the styled `"Lost in the wilds"` HTML page for browser routes (keeping API `/api/*` returning appropriate JSON error codes).
3. Opening `/?table=ZZZZZZ` (invalid/unknown table code) must show a clear `"table not found"` state rather than silently dumping the user onto the home page.
4. Reserve space for status icons at 320 and 390 px. Keep the first letter and full battlefield name readable even on Rubicon Tribune and Thirteenth.
5. Persist deck filters and view via URL parameters or sessionStorage. Deck + List + Red must return unchanged after reload.
6. Fix duel record grammar: `"You declines to block."` → `"You decline to block."`.
7. Raise contrast on the first color-filter button (`.set-schools > button:nth-child(1)`, phone Light) from `4.16:1` to `>= 4.5:1`.
8. Bring undersized interactive tap targets on guide, set, and legal pages to `>= 44×44px` on mobile (header home sigil, guide chapters/search/back-to-top/CTA, set prev/next/copy/card-data/print/clear-filters/examples, legal header links). Keep `0px` horizontal overflow across `320/390/1440`.
9. Keep the turn number visible in the turn label at `390px` (don't truncate away the number), keep the home sigil visible at `320px`, and make the phone response-window stack list comfortable to read (more than ~1.3 rows visible).
10. Where a non-obvious action appears twice (e.g. identical `"Play Cisalpine Ford"` rows), distinguish them clearly if trivial.
11. Note any pricing honestly if the custom-set sign-in gate hides the `$15` price mentioned in Terms/Privacy.

## Verification

- Fresh isolated review before merge & live deploy to `https://maelstrom.mistystep.io`.
- Bump version cleanly, verify live on `320×568`, `390×664`, `390×844`, and `1440×900` in Light and Dark OS themes (including a real solo duel reaching main phase to prove hand visibility + real `curl -I` HTTP 404 checks + 0 console/page errors).
