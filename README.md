# Web3 Prospecting Desk

A static research desk for early-stage Web3 projects on X: small accounts (50–800 followers) that post actively but get little engagement. Filter by category, chain, tier, batch and follower range, open any project for its full record, and export the current view to CSV.

Built with Vite and plain JavaScript. No framework, no runtime dependencies.

## Updating the data

All data lives in one file: `public/prospects.json`. The app reads it at load time, so adding a batch never needs a code change.

```bash
scripts/publish.sh                      # copies /workspace/web3-prospects/prospects.json
scripts/publish.sh path/to/prospects.json
```

The script copies the file in, validates it, commits and pushes to `main`. Render rebuilds on push, and the site updates in about a minute.

Doing it by hand works too: replace `public/prospects.json`, commit, push.

`npm run build` runs `scripts/validate.mjs` first. If the JSON is malformed, a required field is missing, or a handle is duplicated, the build fails and Render keeps serving the previous deploy.

## Record shape

Each entry is an object with these fields:

| Field | Notes |
| --- | --- |
| `name`, `handle`, `profile_url` | Project name, `@handle`, X profile link |
| `followers` | Number |
| `category_id`, `category` | `category_id` is 1–9 |
| `chain`, `website` | Free text; `website` is linked when it starts with `http` |
| `last_post_date`, `last_post_iso` | Display date and ISO timestamp (used for sorting) |
| `engagement` | Array of `{ date, url, likes, replies, reposts, views }` for the latest posts |
| `avg_likes` | Used by the "Lowest avg likes" sort |
| `why_low_engagement`, `building_evidence`, `founder`, `contact_route`, `why_potential_client` | Text |
| `batch`, `priority_rank`, `priority_tier` | Tier is `A`, `B` or `C` |
| `bio` | Optional |

Categories: 1 Perps & derivatives · 2 Exchanges · 3 Trading bots · 4 Terminals · 5 Casinos & prediction markets · 6 DeFi & yield · 7 Launchpads · 8 Wallets & analytics · 9 Ecosystem projects.

## Local development

```bash
npm install
npm run dev       # http://localhost:5173
npm run build     # outputs dist/
```

## Hosting

Render static site. Build command `npm ci && npm run build`, publish directory `dist`, auto-deploy on push to `main`. See `render.yaml`.
