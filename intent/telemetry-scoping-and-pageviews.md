# Scoped production events and error delivery

1. Keep the maelstrom Sentry project and PostHog integrations on Cloudflare Worker wildmagic. Keep POSTHOG_API_KEY, POSTHOG_KEY, POSTHOG_REGION and SENTRY_DSN in Worker bindings.
2. Accept `env.POSTHOG_API_KEY || env.POSTHOG_KEY` and default `POSTHOG_REGION` to `"us"` when unset.
3. Stamp EVERY exported PostHog event with `$host: "maelstrom.mistystep.io"`, `project: "maelstrom"`, `repo: "misty-step/maelstrom"`, and `environment: "production"`.
4. Emit a `$pageview` event alongside page-open observations (`home_opened`, `guide_opened`, `sets_opened`, `table_opened`, or Worker HTML page serves) so Overmind Vitals reports visitors, pageviews, and product events.
5. Detect `MistyStep-Simulacra` and `MistyStep-QA` in incoming request `User-Agent` headers and tag synthetic traffic with `traffic_source: "simulacra"` or `"qa"` (never polluting human metrics or dev/preview traffic).
6. Ensure Worker uncaught/5xx errors and queued error signals deliver cleanly to `env.SENTRY_DSN` with valid envelope headers.

## Verification

- Update `tests/signals.test.ts` to verify `POSTHOG_API_KEY` fallback, `$host`/`project`/`repo`/`environment` tags, `$pageview` export, QA/Simulacra tagging, and Sentry envelope format.
- After deploy to `https://maelstrom.mistystep.io`, verify live PostHog events appear scoped to `maelstrom.mistystep.io` and Overmind `/api/projects/misty-step/maelstrom/vitals` reports live PostHog activity and connected Sentry health.
