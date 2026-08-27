# Sentinel — Design System (hand to another agent)

Use this to build a **Databricks app UI** that matches the "Sentinel" look: a
federal program-integrity / fraud-prevention app. The full, ready-to-use
stylesheet is **`sentinel-ui.css`** — link it and use the class names below.
This doc explains the *intent* so you apply it correctly, not just literally.

---

## 1. The vibe (one paragraph)

Serious, governmental, trustworthy — a "control room" for money that hasn't
moved yet. Ground is **ink-navy**, the one accent is a **watchtower brass/amber**
("sentinel"), governance is a cool **teal**. Risk is a **separate** traffic
system — green = release, amber = hold, red = investigate — and it is NOT the
accent. Data, IDs and labels are always in **monospace**; prose is a clean
humanist sans; big numbers and headings are a slightly condensed grotesque.
Warm illustrations (if any) sit on the cool UI as framed "photos".

**Don't** drift into generic AI defaults: no cream+serif+terracotta, no lone
acid-green pop, no purple→blue gradient hero, no emoji section markers, no
everything-centered, no rounded-lg-on-everything.

---

## 2. Fonts

Add to `<head>`:

```html
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Archivo:wght@600;700;800;900&family=Public+Sans:wght@400;500;600;700&family=IBM+Plex+Mono:wght@400;500;600&display=swap">
```

| Role | Family | Used for |
|---|---|---|
| Display | **Archivo** (700–900) | h1–h4, big KPI/impact numbers |
| Body | **Public Sans** (400–700) | all prose, UI text (it's the US federal design-system face — on-theme) |
| Mono | **IBM Plex Mono** (400–600) | eyebrows, labels, table headers, IDs, metrics, chips, arrow labels |

Numbers that line up in columns get `font-variant-numeric: tabular-nums`.
Headings get `text-wrap: balance`. Keep running text near 65ch.

---

## 3. Color tokens

Theme-aware (three states: bare `:root` = light, `prefers-color-scheme:dark`
guarded by `:not([data-theme="light"])`, and `:root[data-theme="dark"]` for an
explicit toggle). Style **only** through tokens — never hardcode a hex inside a
component. The original pitch deck was **dark-only**; the CSS ships both themes
so an app can offer a toggle.

| Token | Light | Dark | Meaning |
|---|---|---|---|
| `--bg` | `#f4f6f9` | `#090e15` | page ground |
| `--surface` | `#ffffff` | `#0f1620` | raised panels / figures |
| `--surface-2` | `#eaeef4` | `#131c28` | cards, boxes, bars |
| `--surface-3` | `#e0e6ef` | `#1a2533` | inner / hover / inputs |
| `--ink` | `#141d2b` | `#eef2f7` | primary text |
| `--muted` | `#586275` | `#9aa7b8` | secondary text |
| `--faint` | `#8a94a5` | `#5f6c7c` | captions, axes, tertiary |
| `--line` | `#d2d9e4` | `#26333f` | borders / hairlines |
| `--accent` | `#a96a12` | `#e6ac47` | **brass** — marks, borders, active state |
| `--accent-strong` | `#8a5510` | `#f4cd7c` | brass **emphasis text** on a surface |
| `--govern` | `#0e7a72` | `#48c3b8` | **teal** — governance (Unity Catalog / AI Gateway) |
| `--rel` | `#2c8a5f` | `#4fbf85` | release (green) |
| `--hold` | `#b17d17` | `#e6ac47` | hold (amber) |
| `--inv` | `#bb3b2e` | `#ec6a5a` | investigate (red) |

**Rules that make it read as *chosen*, not defaulted:**
- Neutrals carry a slight blue bias toward the accent — don't swap for pure grey.
- `--accent` for marks/borders/active; `--accent-strong` for accent-colored **text** (it has the contrast).
- Semantic colors (`--rel/--hold/--inv`) are for *state only* and are separate from the accent. Never use red/green as decoration.
- Tints come from `color-mix(in srgb, var(--inv) 15%, transparent)` — never a second hardcoded hex.
- `body` must set `background: var(--bg)` explicitly.

---

## 4. Component catalog (class → when to use)

All in `sentinel-ui.css`. Copy the markup patterns.

**Eyebrow + heading**
```html
<span class="eyebrow">Pre-disbursement queue</span>
<h2>The worst case, first.</h2>
```

**KPI tiles** — summary before detail. `.alert` turns the number red.
```html
<div class="kpis">
  <div class="kpi alert"><div class="v">$12.4M</div><div class="l">high-risk exposure</div></div>
  <div class="kpi"><div class="v">180</div><div class="l">flagged today</div></div>
  <div class="kpi"><div class="v">47</div><div class="l">held</div></div>
</div>
```

**Risk pill** — encode state in color + form: `.rp.high / .mod / .low`.
```html
<span class="rp high">HIGH</span>
```

**Data table** — `table.q`; flag a row with `class="hi rowflag"` (tint + left severity stripe); IDs get `.id` (mono).

**Disposition cards** — a ranked choice; the recommended one is `.hold` (2px border + tint). Variants `.rel / .hold / .inv` color the `.tag`.
```html
<div class="dcard hold"><div class="lft"><span class="tag">HOLD ★</span> verify first</div><span class="rec">$18.6K · +2d</span></div>
```

**Chat dock** — `.chat` > `.bubble.user` (brass) / `.bubble.ai` (surface). `.draft` = dashed pre-drafted artifact. `.gwtag` = "◆ … via Unity AI Gateway" governance footnote.

**Device frame** — wrap any screen mockup so it reads as a product screenshot:
```html
<div class="device">
  <div class="mbar"><span class="dot" style="background:#e05c54"></span>…<span class="u">app.databricksapps.com / queue</span></div>
  <div class="mbody"> …screen… </div>
</div>
```

**Buttons** — `.btn`, `.btn.primary` (amber, for the recommended action), `.btn.ghost`.

**Pills / filters** — `.pill`, active = `.pill.on` (brass).

**Cards** — generic `.card` in `.grid-auto`; `.kick` = mono kicker label.

---

## 5. Diagrams (inline SVG)

If the app shows an architecture/flow diagram, hand-author inline `<svg>` and
style children with these classes (all in the CSS): `.d-box` / `.d-box2`
(nodes), `.d-title` / `.d-sub` (labels), `.d-rail` (layer labels), `.d-tag`
(category tags), `.alab` (arrow labels), `.band-ai` / `.band-gov` (the two
governance bands — brass = AI plane, teal = data plane), `.t-ai` / `.t-gov`
(band titles), `.flow-ai` / `.flow-data` (edges).

**Encoding convention (keep it consistent):**
- **Solid brass edge (`.flow-ai`)** = an AI / model call — routed through the Unity AI Gateway.
- **Thin faint edge (`.flow-data`)** = data / SQL — governed by Unity Catalog.
- Label every arrow (mono, `.alab`). Define arrowhead `<marker>`s inside each `<svg>`.
- Wrap in `.figframe`; add a `.legend` with `.lg` rows only when an encoding repeats.

---

## 6. Layout

- Content width `~1120px` (`.container`).
- Lay groups out with `.grid2` / `.grid-auto` / `.cluster` / `.stack` using `gap` — not per-element margins.
- Wide content (tables, diagrams) scrolls inside its own `overflow-x:auto` box; the page body never scrolls sideways.
- Radii: `~10–16px`. Elevation via the `--shadow` token (deeper in dark).
- Respect `prefers-reduced-motion` (the CSS already kills transitions/animations there).
- Visible `:focus-visible` (already set to a brass outline).

---

## 7. Copy voice

Write from the user's side of the screen. A control says what it does
("Approve hold" → toast "Held"). Errors say what went wrong and the fix.
Specific over clever. In this domain: "release / hold-for-verification /
refer-to-investigation", "pre-disbursement queue", "projected recovery vs.
citizen-delay cost", "governed data · governed recommendation · governed AI".

---

## 8. Illustrations (optional)

Warm, characterful raster art (e.g. Pixar-style scenes) can carry emotional
beats. Frame them with `.shot` (rounded, hairline border, soft shadow + faint
brass ring) so they sit deliberately on the cool UI. Keep them for *story*
moments; keep operational screens clean and data-first.

---

### TL;DR for the build agent
Link `sentinel-ui.css`, add the Google-Fonts `<link>`, and compose with the
classes above. One brass accent; teal only for governance; red/amber/green only
for risk state; monospace for every label/number; ink-navy ground; theme-aware
via `data-theme`. Don't hardcode colors — use the tokens.
