# Play and explore through the public API

1. An agent can discover Maelstrom through /openapi.json (OpenAPI 3.1), /llms.txt, /agents.md and /api/health. The guide and GET /api/worlds list the same available public sets with working page and JSON links. Keep private worlds out of both.
2. Preserve JSON access to guest play, rooms, drafts, deck decisions and legal moves. Keep version, seat and retry checks, privacy and errors consistent with the browser. Scoped personal reads under /api/v1 never confer a player session or write authority.
