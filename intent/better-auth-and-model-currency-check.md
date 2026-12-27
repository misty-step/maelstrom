# Account parity and current models

1. Verify Better Auth email links, passkeys, API keys, session persistence, account linkage, redirects, origins and sign-out with real bindings and D1 migrations. Keep one authentication system with legacy account continuity. Sign-in, account controls and play follow live OS theme changes with crisp contrast at 1280 px and above and at 390 px.
2. Use approved current roster models throughout source, Workers, scripts, evals, tests, docs and configuration, including the Rome CLI and benchmark tests. Retire executable references to `opus-5.5`, `opus-5-5`, `fable-5`, `gpt-5.6`, `haiku` and bare `sonnet`. Check the applicable arm before substituting `claude-sonnet-5-6` or `opus-5-6`.

## Verification

- `npm run typecheck`, `npm test`, and `npm run build` pass on the Boat worker.
- Repo-wide grep confirms zero remaining executable references to `opus-5-5`, `opus-5.5`, `fable-5`, `gpt-5.6`, or `haiku`.
- Capture and inspect real screenshots of auth flow and main UI in **both Light and Dark themes** on desktop (`1280px+`) and mobile (`390px`).
- Require an independent blind reviewer with fresh context before merging/releasing.
