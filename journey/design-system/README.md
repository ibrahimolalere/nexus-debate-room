# Nexus Journey — Design System for Figma

Generated from production CSS tokens in:

- `public/nexus/css/theme.css`
- `public/nexus/css/nexus-ui.css`

**Theme:** Glassmorphism + Material 3 roles · Poppins · dark atmospheric base `#05060f` · sky accent `#219bef`

---

## What you get

| File | Purpose |
|------|---------|
| [`tokens.studio.json`](./tokens.studio.json) | **Import into Figma via Tokens Studio** (recommended) |
| [`tokens.json`](./tokens.json) | W3C Design Tokens Community Group style export |
| [`components.md`](./components.md) | Component inventory + specs mapped from CSS classes |
| [`figma-setup.md`](./figma-setup.md) | Step-by-step Figma build checklist |

---

## Import into Figma (Tokens Studio)

1. Install **Tokens Studio for Figma** (Figma Community plugin).
2. Open a new Figma file → run Tokens Studio.
3. **Sync → Import** → choose `tokens.studio.json` (or paste contents).
4. Token sets: `global` (dark default) + `light` (overrides).
5. **Styles → Create styles** from tokens (colors, text, shadows, radii).
6. Build components using specs in `components.md`.

### Alternative: Figma Variables (manual)

1. Create variable collections: **Color / Dark**, **Color / Light**, **Number**, **String**.
2. Map groups from `tokens.json` → `color.brand`, `color.glass`, `dimension.radius`, etc.
3. Bind fills/strokes/radius on components to variables.

> The Figma MCP connected here can **read** existing files only — it cannot create a new Figma file for you. Tokens + specs let you (or a designer) bootstrap the file in minutes.

---

## Core palette (dark)

| Token | Hex / value | Use |
|-------|-------------|-----|
| `pageBase` | `#05060f` | Page background |
| `accent` | `#219bef` | Primary / sky CTA |
| `accentSoft` | `#6bc4f5` | Gradients, soft UI |
| `secondary` | `#9b8af5` | Violet accent |
| `tertiary` | `#f472b6` | Pink accent |
| `onSurface` | `#f4f6fb` | Body text |
| `onSurfaceVariant` | `#b8c0d4` | Secondary text |
| `glass/bg` | `rgba(255,255,255,0.15)` | Frosted panels |
| `glass/border` | `rgba(255,255,255,0.32)` | Glass stroke |

## Glass recipe

```
Fill:     glass/bg
Stroke:   1px glass/border
Blur:     28px + saturate 1.9
Shadow:   0 10px 36px rgba(0,0,0,0.38)
Highlight: inset 0 1.5px 0 rgba(255,255,255,0.26)
Radius:   16–32 or pill 9999
```

## Typography

- **Family:** Poppins (400 / 500 / 600 / 700 / 800)
- **Body:** 14 / 20 / tracking 0.1
- **Kicker:** 11 / 600 / tracking 2.5 / uppercase
- **Display:** ~30 / 700

## Layout chrome

- Header height: **52**
- Header top air: **12** (desktop) / **10** (mobile)
- Content max width: **1360**

---

## Keep code ↔ Figma in sync

Source of truth in code: CSS custom properties in `theme.css`.

When tokens change in CSS, re-export or update these JSON files, then re-import in Tokens Studio.

Optional later: Style Dictionary pipeline from `tokens.json` → CSS variables.
