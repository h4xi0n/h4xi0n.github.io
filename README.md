# SYNTH-LAB // Arun Krishnan — GitHub Pages Portfolio

Static, zero-backend, zero-dependency developer portfolio designed as an **Engineering Field Instrument & Spec-Sheet** (`SYNTH-LAB`), built with semantic HTML5, modern CSS3, and progressive-enhancement vanilla JavaScript.

## Portfolio Sections (`00.Spec` – `04.I/O`)

- `00.Spec` (`#about`) — Masthead, **UNIT // AK-08** Instrument Spec Plate metrics, and primary navigation.
- `01.Systems` (`#systems`) — Interactive Workbench for 6 shipped engineering modules (`MOD-01` Video Editor Agent System / VEAS, `MOD-02` MAS Cursor Framework, `MOD-03` Modular Mobile Video Editor SDK, `MOD-04` High-Scale Consumer Video & Streaming Platform Revamp, `MOD-05` Enterprise Mobility & Device Security Platform, `MOD-06` Multi-Module Role-Based Parental & Device Control Architecture) with domain filtering, module rail selection, and interactive pipeline-stage topology inspection.
- `02.Timeline` (`#experience`) — Anonymized Service Log (`LOG-01`–`LOG-03`), engineering leadership, and academic credential (BCA – MG University, Kerala).
- `03.Pinout` (`#capabilities`) — 6-category Systems & Stack Matrix (Core Engineering, AI Dev Tools, Languages & Frameworks, Architecture & Design, Testing & CI/CD, Security & Auth).
- `04.I/O` (`#contact`) — Direct Contact channels (email, phone, GitHub, LinkedIn) with clipboard copy support.
- **Navigation & No-JS Fallback** — `Ctrl+K` / `/` Quick-Jump palette and full No-JS `<details>` progressive enhancement across modules.

## Architecture & Files

- `index.html` — Semantic HTML5 spec-sheet portfolio (`00.Spec`–`04.I/O`), Quick-Jump dialog, `<meta name="aurx-endpoint" content="">` configuration hook, and the lazy-loaded `@aurx/embed` (`#aurx-chat-host`) assistant container.
- `styles.css` — Dual-chassis design tokens (**Daylight Lab** & **Darkroom**), system sans/monospace stacks, WCAG 2.2 AA contrast, `44x44px` touch targets, `#aurx-chat-host` responsive framing, and `prefers-reduced-motion` support.
- `script.js` — Progressive enhancement for domain filtering, module rail selection, pipeline-stage inspection, `Ctrl+K` / `/` quick-jump palette, theme persistence + `<aurx-chat theme="...">` sync, clipboard copy with fallback, lazy-loader for `aurx-embed.iife.js`, and `StaticAurxClient` (`AurxApiClient` adapter with live `@aurx/server` + static fallback).
- `aurx-embed.iife.js` — Compiled `@aurx/embed` (`<aurx-chat>` Shadow DOM Web Component & `AurxEmbed.Aurx.init()` runtime) built from `https://github.com/h4xi0n/aurx.ai`, lazy-loaded only on `#aurx-fab` click.
- `aurx-kb.json` — Pre-vectorized public-only knowledge base (`version: 1`, `10` documents, `20` chunks, `256`-dim L2-normalized FNV-1a embeddings, `visibility: "public"`, `allowedRoles: ["public"]`) generated strictly from `index.html`.
- `.nojekyll` — Empty marker file disabling Jekyll processing on GitHub Pages.

## Aurx.ai Embedded Portfolio Assistant (`@aurx/embed`)

The floating **Ask Aurx.ai** button (`#aurx-fab`) lazy-loads `aurx-embed.iife.js` on first click (zero upfront bundle cost on initial page load) and mounts `<aurx-chat>` inside `#aurx-chat-host` via `Aurx.init(config, target, { apiClient })` with automatic **Daylight Lab** (`light`) / **Darkroom** (`dark`) theme synchronization:

1. **Live `@aurx/server` + Automatic Static Fallback** — Set `<meta name="aurx-endpoint" content="https://your-aurx-server/api/v1">` in `index.html` (or `data-endpoint` on `#aurx-widget`) to stream from a live `@aurx/server` instance. When empty (default GitHub Pages) or if the endpoint fails / returns `429` or `5xx`, `StaticAurxClient` transparently falls back to client-side RAG over `aurx-kb.json`.
2. **Lazy Vector KB Load** — Fetches `aurx-kb.json` on first query/health check and builds an in-memory BM25 index over the public chunks.
3. **Hybrid Retrieval & Zero-Hallucination Gate** — Combines `256`-dim FNV-1a cosine similarity, BM25 lexical scoring, and identifier matching via Reciprocal Rank Fusion (`RRF`, `k = 60`), enforcing `minScore = 0.25` and returning grounded `[1]..[k]` citations.
4. **Rebuilding the KB** — Whenever `index.html` content changes, regenerate `aurx-kb.json` from the repository root:

```bash
python scripts/build_aurx_kb.py
```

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
