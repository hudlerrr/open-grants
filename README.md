# Open Grants

Public committee RAG reports, turned into grant explorers.

Two programmes live: Tower Hamlets MCGP and London Councils pan-London grants. The borough index maps where the rest of London publishes awards, evaluation, or neither.

## Layers

| Route | Layer | Status |
|-------|-------|--------|
| `/` | Home | Product-first — explorers, then coverage |
| `/tower-hamlets` | L3 — Tower Hamlets MCGP | Live — explorer + insights |
| `/london-councils` | L2 — Pan-London Grants Committee | Live — explorer + insights |
| `/coverage` | L1 — London Borough Coverage Index | Live (light scan, Jul 2026) |
| `/method` | Method, identifiers, scope | Live |
| `/sources` | Committee packs + text extracts | Live |

## Data

- `public/data/borough-coverage.json` — 33 boroughs + 2 pan-London bodies (`GB-LAE-*`, ONS `E09*`)
- `public/data/mcgp-grants/` — TH MCGP project / theme / ward JSON
- `public/data/london-councils/` — LC projects, RAG matrix, priority summary
- `public/data/sources/` — text extracts the parsers ran on

Research notes live in `docs/notes/prototype-open-grants/` (sibling repo), not here.

## Stack

Astro 4 static site. Vanilla JS for map/table interactivity.

## Dev

```bash
npm install
npm run dev       # localhost:4321
npm run build     # static output → dist/
```

## Deploy

Static host (Render static site / Netlify / Cloudflare Pages). No server required.
