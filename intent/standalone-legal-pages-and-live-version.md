# Standalone Plain-English Legal Pages and Live Version Health Endpoint

Fix Maelstrom's legal routes and observability contract so `/privacy` and `/terms` render true standalone plain-English pages instead of the root app shell, and `/api/health` reports the live deployed version.

## Requirements
- **True standalone `/privacy` and `/terms` pages:** Serve real, readable, plain-English Privacy Policy and Terms of Service documents at `/privacy` and `/terms` (never returning the generic root SPA shell without legal content), matching Maelstrom's Light and Dark themes on desktop and 390px phones, and link both clearly from Maelstrom's footer. Identify Misty Step as the operator under Tennessee law with `hello@mistystep.io` for privacy, deletion, and support requests, accurately describing guest play, optional sign-in, saved decks/sets, and telemetry.
- **Live version reporting:** Include the real deployed semver `version` and commit `sha` on `/api/health`.
