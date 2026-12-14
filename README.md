# SYNTH-LAB // Arun Krishnan — GitHub Pages Portfolio

Static, zero-backend, zero-dependency developer portfolio designed as an **Engineering Field Instrument & Spec-Sheet** (`SYNTH-LAB`), built with semantic HTML5, modern CSS3, and progressive-enhancement vanilla JavaScript.

## Architecture & Contents

- `index.html` — Semantic HTML5 spec-sheet portfolio (`00.Spec` Masthead, `01.Systems` Interactive Workbench for 6 flagship systems, `02.Pinout` Capabilities Matrix, `03.I/O` Contact, and `Ctrl+K` / `/` Quick-Jump dialog) with full No-JS `<details>` progressive enhancement.
- `styles.css` — Dual-chassis design tokens (**Daylight Lab** & **Darkroom**), system sans/monospace stacks, WCAG 2.2 AA contrast & `44x44px` touch targets, and `prefers-reduced-motion` support.
- `script.js` — Progressive enhancement for domain filtering, module rail selection, interactive pipeline-stage topology inspection, `Ctrl+K` / `/` quick-jump palette, theme persistence, and clipboard copy with fallback.
- `.nojekyll` — Empty marker file disabling Jekyll processing on GitHub Pages.

## Local Preview

Serve `github-page/` locally using Python:

```bash
python -m http.server 8080 -d github-page
```

Then open `http://localhost:8080/` in your browser.

## Pre-Deploy Confidentiality & Bundle Checks

Verify total uncompressed bundle size is `<= 250 KB` (`256,000` bytes) and run a case-insensitive confidentiality scan to ensure zero employer or proprietary project names appear in `github-page/`.
