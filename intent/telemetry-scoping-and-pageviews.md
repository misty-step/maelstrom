# Maelstrom PostHog Scoping, Pageviews & Sentry Wiring

## Why
Maelstrom (`maelstrom.mistystep.io`, Cloudflare Worker `wildmagic`) already batches D1 `product_events` to PostHog and Sentry in `src/signals.ts`, but Overmind Vitals showed 0 PostHog events and unlinked Sentry because the `maelstrom` Sentry project did not exist, Worker secrets were unbound, and `signals.ts` omitted `$host`, `project`, `repo`, `environment`, and `$pageview`.

## Desired Behavior
- The `maelstrom` Sentry project is now created and `POSTHOG_API_KEY`, `POSTHOG_KEY`, `POSTHOG_REGION`, and `SENTRY_DSN` are already bound on Cloudflare Worker `wildmagic`.
- Update `src/signals.ts` (and its Worker caller):
  - Accept `env.POSTHOG_API_KEY || env.POSTHOG_KEY` and default `POSTHOG_REGION` to `"us"` when unset.
  - Stamp EVERY exported PostHog event with `$host: "maelstrom.mistystep.io"`, `project: "maelstrom"`, `repo: "misty-step/maelstrom"`, and `environment: "production"`.
  - Emit a `$pageview` event alongside page-open observations (`home_opened`, `guide_opened`, `sets_opened`, `table_opened`, or Worker HTML page serves) so Overmind Vitals reports visitors, pageviews, and product events.
  - Detect `MistyStep-Simulacra` and `MistyStep-QA` in incoming request `User-Agent` headers and tag synthetic traffic with `traffic_source: "simulacra"` or `"qa"` (never polluting human metrics or dev/preview traffic).
  - Ensure Worker uncaught/5xx errors and queued error signals deliver cleanly to `env.SENTRY_DSN` with valid envelope headers.

## Verification
- Update `tests/signals.test.ts` to verify `POSTHOG_API_KEY` fallback, `$host`/`project`/`repo`/`environment` tags, `$pageview` export, QA/Simulacra tagging, and Sentry envelope format.
- After deploy to `https://maelstrom.mistystep.io`, verify live PostHog events appear scoped to `maelstrom.mistystep.io` and Overmind `/api/projects/misty-step/maelstrom/vitals` reports live PostHog activity and connected Sentry health.
