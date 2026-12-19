# Changelog

## v0.2.0 · 2026-12-19

- Standardize accounts on self-hosted Better Auth with Cloudflare D1 (`migrations/0014_better_auth.sql`) and Cloudflare Email Sending (`maelstrom@forms.mistystep.io`) for one-tap magic-link sign-in and passkey authentication.
- Preserve instant guest play with automatic seat, deck, and saved-world promotion or merge on sign-in, alongside zero-lockout migration and sign-in continuity for existing password accounts, recovery codes, passkeys, `studio_hosts` aliases, and `dashboard_access` grants.
- Add scoped read-only Personal API Keys (`/api/keys`, `/api/v1/{me,worlds,drafts,matches}`) with once-only key reveal, instant revocation, and plain-text `/agents.md` guide.
- Refresh `@misty-step/manaburn` to `0.6.0` (`master`) and ship Light/Dark and 390px mobile parity across sign-in, passkey, settings, and API key surfaces.

## v0.1.0 · 2026-12-19

- Publish the Ancient Rome Game Master comparison and a headless, offline-replayable benchmark with three compiled editions, eight-seat draft histories and six blind readings.
- Refresh Manaburn to upstream master. No new game routes, migrations, production commissions or payment changes.
