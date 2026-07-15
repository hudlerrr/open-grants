# Open Grants (working title)

Making public grant *spend* meet public *performance* across London authorities.

360Giving opens awards. Council evaluation stays on each borough's own cycles and methods — rarely tied back to what was funded. This site maps the gap.

## Layers

| Route | Layer | Status |
|-------|-------|--------|
| `/` | L1 — London Borough Coverage Index | Live (W1 light scan, Jul 2026) |
| `/london-councils` | L2 — Pan-London bodies | Stub |
| `/tower-hamlets` | L3 — Tower Hamlets MCGP deep dive | Stub + link to prototype |
| `/method` | Scoring methodology | Live |

## Data

- `public/data/borough-coverage.json` — 33 boroughs + 2 pan-London bodies
- `public/data/london-boroughs.geojson` — ONS simplified boundaries (E09 codes)

Research notes live in `docs/notes/prototype-open-grants/` (sibling repo), not here.

## Stack

Astro 4 static site. No framework dependencies. Vanilla JS for map/table interactivity.

## Dev

```bash
npm install
npm run dev       # localhost:4321
npm run build     # static output → dist/
```

## Deploy

Static host (Render static site / Netlify / Cloudflare Pages). No server required.
