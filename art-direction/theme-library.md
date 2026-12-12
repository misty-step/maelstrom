# Choosing pictures for Wild Magic

[The catalog](../src/themeArt.json) describes 644 original Nano Banana 3 paintings, each with a short subject name, visual tags, a school and a role. The 460 base pictures, 69 Wonders and 115 Observatory pictures give each of 23 card slots 28 options. Land and background art are separate. The catalog’s `legend` role includes portraits of royalty as well as titans. Each set has five mythic creatures in slot 15.

The generator chooses from this library as the world is created. It compares terms in the setting to visual tags, favors matching schools and gives signature cards first choice. It avoids the same file within a set and penalizes paintings used in up to four recent sets. The world stores the result so repeat copies of a card share its identity. Different paintings may depict similar subjects. A library of 644 cannot supply new artwork forever or portray every suggestion literally.

## Illustration costs

The Nano Banana 3 CLI’s December 2026 dry runs estimate $0.04 per 1K image and $0.12 per 4K image. These estimates exclude retries, hosting, inference for set design and any difference in provider billing.

| Method                                                  | New pictures | Estimated image cost per set |
| ------------------------------------------------------- | -----------: | ---------------------------: |
| Match the existing library                              |            0 |                           $0 |
| One 4K sheet for five legends and nineteen weak matches |           24 |                        $0.12 |
| Five individual 1K portraits                            |            5 |                        $0.20 |
| Five 4K school sheets, 23 usable cells each             |          115 |                        $0.60 |
| Individual 1K commissions                               |          115 |                        $4.60 |

A 6-by-4 sheet yields square crops suitable for the 440 px inspection view and 224 px previews. A custom five-sheet set saves roughly 87% over individual 1K calls. Separate calls give more control over individual compositions. For a recurring subject, a single sheet can extend the library for many future sets. For a specific story, reserve a sheet for its leaders and the hardest subjects to match.

## Plan a selective sheet privately

Save the signed-in world export to a private file outside the checkout. The planner accepts a newly authored world, its API response or a room response containing the world. Use Node 26 and the standalone Nano Banana 3 CLI.

```sh
node scripts/plan-art.mjs /private/path/world.json --dry-run
```

The planner validates all 115 slots and their assigned prints. It takes five mythic creatures and the nineteen other pictures whose visual tags overlap least with the title, lore and motifs. Ties favor signature abilities, then use the world seed. Review those picks for synonyms, story importance and visual similarity.

The command writes `brief.txt` and `cells.json` in a fresh owner-only directory under `~/.cache/wildmagic/briefs/`. The map follows row order from the upper left. It includes the card slot, current painting and number of matching terms. Keep both files private. They contain world fiction and titles. The planner omits lobby fields and player records. It requests a local price estimate with a generic prompt, without provider credentials. It has no paid mode and publishes nothing. The [full-edition renderer](render-world.md) is a separate opt-in workflow.

## Verify the catalog

```sh
node --test scripts/theme-art.test.mjs
```

When adding pictures, inspect each crop at both sizes. Confirm the main subject, corner clearance and seams. Give each original a unique subject and an ID relative to `public/art/` without the extension. End the filename with a hyphen and its numeric slot. Tag what is visible, including unusual gestures, materials and relevant locations. The test checks catalog IDs, subjects, roles, image sizes, distinct SHA-256 digests and enough alternatives per slot to support the recent-history window.
