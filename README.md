# SYNTH-LAB // Arun Krishnan — GitHub Pages Portfolio

Static, zero-backend, zero-dependency developer portfolio designed as an **Engineering Field Instrument & Spec-Sheet** (`SYNTH-LAB`), built with semantic HTML5, modern CSS3, and progressive-enhancement vanilla JavaScript.

## Portfolio Sections (`00.Spec` – `04.I/O`)

- `00.Spec` (`#about`) — Masthead, **UNIT // AK-08** Instrument Spec Plate metrics, and primary navigation.
- `01.Systems` (`#systems`) — Interactive Workbench for 7 engineering systems & active builds (`MOD-01` Video Editor Agent System / VEAS, `MOD-02` MAS Cursor Framework, `MOD-03` Modular Mobile Video Editor SDK, `MOD-04` High-Scale Consumer Video & Streaming Platform Revamp, `MOD-05` Enterprise Mobility & Device Security Platform, `MOD-06` Multi-Module Role-Based Parental & Device Control Architecture, `MOD-07` AURX.AI — Grounded Engineering Intelligence & Embeddable RAG) with domain filtering, module rail selection, and interactive pipeline-stage topology inspection.
- `02.Timeline` (`#experience`) — Anonymized Service Log (`LOG-01`–`LOG-03`), engineering leadership, and academic credential (BCA – MG University, Kerala).
- `03.Pinout` (`#capabilities`) — 9-category Systems & Stack Matrix (`PIN-01`–`PIN-09`: Core Engineering, Languages & Platforms, Android Development, AI & Agentic Engineering, AI & Backend Technologies, Architecture & Design, Video & Media Processing, Testing & DevOps, Security & Authentication) in a 3x3 desktop grid.
- `04.I/O` (`#contact`) — Direct Contact channels (email, phone, GitHub, LinkedIn) with clipboard copy support.
- **Navigation & No-JS Fallback** — `Ctrl+K` / `/` Quick-Jump palette and full No-JS `<details>` progressive enhancement across modules.

## Architecture & Files

- `index.html` — Semantic HTML5 spec-sheet portfolio (`00.Spec`–`04.I/O`), Quick-Jump dialog, `<meta name="aurx-endpoint" content="https://15.135.216.71.sslip.io/api/v1">` and `<meta name="aurx-project-id" content="arun-portfolio">` configuration hooks, and the lazy-loaded `@aurx/embed` (`#aurx-chat-host`) assistant container.
- `styles.css` — Dual-chassis design tokens (**Daylight Lab** & **Darkroom**), system sans/monospace stacks, WCAG 2.2 AA contrast, `44x44px` touch targets, `#aurx-chat-host` responsive framing, and `prefers-reduced-motion` support.
- `script.js` — Progressive enhancement for domain filtering, module rail selection, pipeline-stage inspection, `Ctrl+K` / `/` quick-jump palette, theme persistence + `<aurx-chat theme="...">` sync, clipboard copy with fallback, lazy-loader for `aurx-embed.iife.js`, and `StaticAurxClient` (`AurxApiClient` adapter with live `@aurx/server` + static fallback).
- `aurx-embed.iife.js` — Compiled `@aurx/embed` (`<aurx-chat>` Shadow DOM Web Component & `AurxEmbed.Aurx.init()` runtime) built from `https://github.com/h4xi0n/aurx.ai`, lazy-loaded only on `#aurx-fab` click.
- `aurx-kb.json` — Pre-vectorized public-only knowledge base (`version: 1`, `11` documents, `22` chunks, `256`-dim L2-normalized FNV-1a embeddings, `visibility: "public"`, `allowedRoles: ["public"]`) generated strictly from `index.html`.
- `scripts/ingest_portfolio_to_aurx.py` — Zero-dependency Python 3 stdlib CLI that ingests both (1) the 11 public resume/portfolio documents from `aurx-kb.json` and (2) all public non-fork GitHub repositories for `h4xi0n` (metadata + bounded `README.md` via GitHub REST API, optional `GITHUB_TOKEN`, `--skip-github` for offline dry-runs) into `https://15.135.216.71.sslip.io/api/v1/documents` under `projectId="arun-portfolio"` using `AURX_STAFF_TOKEN` (or `AURX_INGEST_TOKEN`).
- `.github/workflows/ingest-aurx.yml` — Hardened GitHub Actions workflow (`contents: read`, SHA-pinned actions) that automatically runs `scripts/ingest_portfolio_to_aurx.py` on `push` to `main` (when `aurx-kb.json`, `scripts/ingest_portfolio_to_aurx.py`, or the workflow changes), daily on `schedule` (`cron: "0 3 * * *"`), or via `workflow_dispatch`.
- `.nojekyll` — Empty marker file disabling Jekyll processing on GitHub Pages.

## Aurx.ai Embedded Portfolio Assistant (`@aurx/embed`)

The floating **Ask Aurx.ai** button (`#aurx-fab`) lazy-loads `aurx-embed.iife.js` on first click (zero upfront bundle cost on initial page load) and mounts `<aurx-chat>` inside `#aurx-chat-host` via `Aurx.init(config, target, { apiClient })` with automatic **Daylight Lab** (`light`) / **Darkroom** (`dark`) theme synchronization:

1. **Live `@aurx/server` (`nvidia-nim`) + Automatic Static Fallback** — Configured via `<meta name="aurx-endpoint" content="https://15.135.216.71.sslip.io/api/v1">` and `<meta name="aurx-project-id" content="arun-portfolio">` in `index.html` (or `data-endpoint` / `data-project-id` on `#aurx-widget`), passing `projectId: "arun-portfolio"` and `modelProvider: "nvidia-nim"` to `Aurx.init()` and `StaticAurxClient.streamLive()`. If the endpoint is empty, unreachable (network error), returns `429` / `5xx`, or returns `retrieval_empty` (e.g., before `arun-portfolio` is ingested on EC2), `StaticAurxClient` transparently falls back to client-side RAG over `aurx-kb.json`.
2. **Lazy Vector KB Load** — Fetches `aurx-kb.json` on first fallback query/health check and builds an in-memory BM25 index over the public chunks.
3. **Hybrid Retrieval & Zero-Hallucination Gate** — Combines `256`-dim FNV-1a cosine similarity, BM25 lexical scoring, and identifier matching via Reciprocal Rank Fusion (`RRF`, `k = 60`), enforcing `minScore = 0.25` and returning grounded `[1]..[k]` citations.
4. **Rebuilding & Ingesting the KB** — Whenever `index.html` content changes, regenerate `aurx-kb.json` from the parent workspace root, and ingest the public documents into `@aurx/server` under `projectId="arun-portfolio"`:

```bash
# Validate KB + GitHub repo payloads locally (from github-page/)
python scripts/ingest_portfolio_to_aurx.py --dry-run

# Offline dry-run (KB docs only, skipping GitHub API calls)
python scripts/ingest_portfolio_to_aurx.py --dry-run --skip-github

# Live ingest locally (supports AURX_STAFF_TOKEN or AURX_INGEST_TOKEN; optional GITHUB_TOKEN avoids rate limits)
AURX_STAFF_TOKEN=... GITHUB_TOKEN=... python scripts/ingest_portfolio_to_aurx.py
```

5. **GitHub Actions Auto-Ingest (`.github/workflows/ingest-aurx.yml`)** — Pushing updates to `aurx-kb.json`, `scripts/ingest_portfolio_to_aurx.py`, or `.github/workflows/ingest-aurx.yml` on `main`, running on the daily `0 3 * * *` UTC cron schedule (to pick up new public GitHub repos automatically), or triggering **Actions -> Ingest Aurx Portfolio KB -> Run workflow** via `workflow_dispatch` automatically validates `--dry-run` and runs `python scripts/ingest_portfolio_to_aurx.py` with `GITHUB_TOKEN` and `AURX_STAFF_TOKEN`.
   - **Required Repository Secret**: Configure `AURX_STAFF_TOKEN` under **Settings -> Secrets and variables -> Actions** in `h4xi0n/h4xi0n.github.io`.
   - **Security Hygiene**: Uses least-privilege `permissions` (`contents: read`, `packages: none`, `pull-requests: none`) and immutable 40-character commit SHAs for `actions/checkout` and `actions/setup-python`.

## Local Preview

Serve `github-page/` locally using Python:

```bash
python -m http.server 8080 -d github-page
```

Then open `http://localhost:8080/` in your browser.

## Pre-Deploy Confidentiality & Bundle Checks

1. **Lazy Asset Budget** — Verify `aurx-embed.iife.js` and `aurx-kb.json` are lazy-loaded only on `#aurx-fab` click, keeping initial page load lightweight (`index.html` + `styles.css` + `script.js`).
2. **Confidentiality Scan** — Run a case-insensitive scan across `github-page/` (including `aurx-kb.json`) to confirm zero employer names, client names, or proprietary internal project names appear anywhere in the public bundle.
3. **KB Sync** — Confirm `aurx-kb.json` was regenerated after any `index.html` edits and contains only `visibility: "public"` / `allowedRoles: ["public"]` entries.
