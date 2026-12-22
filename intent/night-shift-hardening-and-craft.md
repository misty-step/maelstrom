# Maelstrom — Night Shift Contrast, Mobile Duel Pinning & Clean Card Overlays

## Why
Dark Phaedrus rated Maelstrom `7/10` — praising its editorial hero, crisp inline mana symbols, hover/bottom-sheet card inspection, and zero-account draft-to-duel loop — while catching glaring last-mile issues: `/how-to-play` has invisible near-black text (`~1.05:1`) on dark art in Light mode, `End turn` clips off the `390×844` screen, duel actions duplicate mana costs, overlays cover stat pills, and unfinished strings leak through.

## Pure User Outcomes
1. **Readable `/how-to-play` hero in both themes:**
   - Force high-contrast light text over the dark night-market artwork on `/how-to-play` in **both** Light and Dark themes (`≥4.5:1` contrast).
2. **Pinned mobile duel action bar (`390×844`):**
   - Shrink excess empty battlefield space and pin `End turn` / `To combat` cleanly inside the `390×844` viewport so primary turn actions are never clipped below the fold.
3. **Single mana cost & clean action labels:**
   - Render each card's mana cost **once** on duel action buttons (never duplicated inline and beneath) and eliminate truncated phone labels (`"Cut the Thr…"`).
4. **Unobstructed stat pills & clean copy:**
   - Move draft selection checkmarks and duel `"+1"`/`"+2"` buff badges so they never overlap creature health or stat pills.
   - Hide `"← Back to game"` when a visitor has no active game; use consistent player identity (`"You"` instead of `"Mage #CFD02EB4"`); fix doubled separator `"LEGENDARY CREATURE · · PHOENIX"`.
5. **Filtering, Light parity & polish:**
   - Reflect active gallery filters in the URL so selections survive reload.
   - Give the duel board genuine Light-mode parity (not a navy board beneath a cream header).
   - Surface set gallery cards higher on mobile set pages, trim the 22.8-screen guide into crisper scannable sections, separate Set mechanics/Tokens out of `"All types"`, standardize card title sizes/rhythm, bump phone rail icon tap targets (`≥44px`), show a subtle guest badge after starting a guest game, and fix `/api/visit` staying open and aborting (`net::ERR_ABORTED`) on navigation.
   - Ship root `IDENTITY.md` and keep honest `v0` SemVer (`v0.9.x`).

## Done Means Seen
Verified independently in a fresh browser across `1440×900` and `390×844` in both OS Light and Dark themes: `/how-to-play` title is high-contrast in Light mode, `End turn` sits fully visible above `y=844` on mobile, mana costs appear once per action, stat pills stay unobstructed, filters survive reload, zero `/api/visit` aborted noise, and zero console errors.
