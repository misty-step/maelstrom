# Illustrate a saved world

Illustrated editions are optional. The game never calls a paid image API when someone starts a draft. An operator can use a saved world to commission five 4K school atlases, then publish the resulting 115 original card illustrations together with a build.

Use Node 26 with the project's dependencies installed and the standalone `nano-banana-3` CLI on your path. Download the signed-in response from `GET /api/worlds/<world-id>` to a private file outside the project. The command accepts that response, a plain world object, or a room response with `view.world`. Only the world name, lore, card titles and ability names are sent with the art brief. Keep the source JSON private.

## Preview

```sh
node scripts/render-world.mjs /path/to/world.json
```

This checks the 115 slots, cached sheets, model and ledger without calling a paid API. A new edition uses a separate `wildmagic-world-<seed>` ledger arm. The CLI estimates $0.12 per atlas and $0.60 for all five. The operator's cap applies to that arm's cumulative estimated spend. Provider billing may differ. A price change, missing balance or different model stops the command. Model fallback and automatic retries are disabled.

## Render and publish

Only after explicit human authorization for paid calls, configure the CLI's scoped `OPENROUTER_IMAGE_API_KEY` or `GEMINI_API_KEY` in the operator's environment and run the following command. Both flags are required. Inherited `NANO_BANANA_APPROVED` has no effect.

```sh
node scripts/render-world.mjs /path/to/world.json --approved --cap 0.60
```

Each school gets a six-by-four sheet. The first 16 cells are creatures, the next seven are spells and the last cell is spare. The packer trims the seams and exports 440-pixel square WebP files. It publishes only a complete folder at `public/art/worlds/<decimal-seed>/`, then adds that number to `src/editions.json`. A second run reuses the finished edition.

Inspect all five sheets and the crops at phone and desktop sizes. Check for subject mismatches, stray text, borders and clipped faces. Include only the completed WebP directory and updated manifest in a release. The render command does not deploy anything.

## Resume

The private cache at `~/.cache/wildmagic/art/<seed>/` holds the five original sheets, SHA-256 receipts and a fingerprint of the brief. Keep this cache for repacking. Reuse the same world file, brief templates and Nano Banana ledger. The command renders only missing sheets and verifies existing receipts. A different brief with the same seed is rejected on that workstation.

If the process stopped unexpectedly, verify the PID in `~/.cache/wildmagic/art/render.lock` has exited before removing that stale lock. A `pending` file names a request whose billing state is uncertain. Inspect the provider's history and the CLI ledger first.

```sh
nano-banana-3 --balance --arm "wildmagic-world-<seed>" --cap 0.60 --json
```

When a charge is confirmed, recover the original output and verify its hash against the ledger. Save the matching digest in `<school>.png.sha256` beside the sheet. If no charge occurred, the missing sheet can be requested again. Only remove `pending` after reconciliation, then preview again. Never raise the cap or change the ledger to work around an unknown charge.

## Offline verification

```sh
node --test scripts/render-world.test.mjs
WILDMAGIC_TEST_ATLASES=/path/to/atlases node --test scripts/render-world.test.mjs
```

Both tests use a local provider substitute and isolated temporary output. The first uses a solid test image. The second exercises real crops from existing `ember0.png`, `tide0.png`, `bloom0.png`, `dusk0.png` and `dawn0.png` atlases without spending.
