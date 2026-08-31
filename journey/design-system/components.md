# Nexus Journey — Component inventory (from code)

Mapped from `public/nexus/css/theme.css`, `nexus-ui.css`, and page shells.

## Foundations

| Layer | CSS source | Figma equivalent |
|-------|------------|------------------|
| Color tokens | `--nx-*`, `--md-sys-color-*` | Color styles / variables |
| Glass material | `--nx-glass-*` | Effect styles (fill + stroke + blur + shadow) |
| Radius | `--md-sys-shape-corner-*` | Corner radius variables |
| Type | Poppins 400–800 | Text styles |
| Motion | `--md-sys-motion-*` | Prototype easing notes |
| Layout chrome | `--header-h/top/gap`, `--max` | Layout grid + auto-layout specs |

## Glass surface recipe (core)

Use on every elevated surface:

1. **Fill:** `glass/bg` or `glass/bg-strong` / `glass/bg-soft`
2. **Stroke:** 1px `glass/border` (or `border-soft`)
3. **Background blur:** 28px, saturate ~190%
4. **Shadow:** `glass` or `glass-lg` (+ optional inset highlight)
5. **Radius:** component-specific (see below)

CSS primitives: `.nx-glass`, `.nx-frost`, `.md-surface`, `.md-card`

---

## Components

### 1. Pill App Bar — `.nx-top-app-bar` / `.nx-pill-bar`

| Prop | Value |
|------|--------|
| Height | 52 |
| Top inset | 12 (desktop) / 10 (mobile) |
| Width | min(1360, 100% − 24) |
| Radius | full (pill) |
| Fill | glass/bg |
| Border | glass/border |
| Shadow | glass |
| Scrolled | glass/bg-strong + glass-lg |

**Slots:** leading (icon btn) · title · trailing (nav chips + theme + progress)

### 2. Icon button — `.nx-icon-btn`

| Prop | Value |
|------|--------|
| Size | 40 (desktop) / 44 (mobile) |
| Radius | full |
| Fill | glass/bg-soft (default) or brand gradient (`.nx-icon-btn-brand`) |
| Icon | Material Symbols Rounded 24 |

### 3. Text / filter chip — `.nx-text-btn`, `.md-chip`

| Prop | Value |
|------|--------|
| Height | ~32–36 |
| Radius | full |
| Padding | 8–16 horizontal |
| Active | primary-container fill + on-primary-container |

### 4. Glass panel / card — `.story-card`, `.subtopics-panel`, `.info-card`

| Prop | Value |
|------|--------|
| Radius | 2xl–3xl (28–32) |
| Fill | glass/bg |
| Border | glass/border |
| Shadow | glass |
| Padding | 16–24 |

### 5. Flip topic card — `.nx-flip-*` (category / topic)

| Face | Content |
|------|---------|
| Front | image, title, kicker |
| Back | title + **full vorspann** (no line-clamp) + CTA |

Radius ~20–24, glass back.

### 6. Hub brand block — `.hub-brand`

| Style | Spec |
|-------|------|
| Kicker | 11 / 600 / tracking 2.5 / uppercase / accent |
| Title | clamp 22–30 / 700 / on-surface |
| Sub | 12.5 / on-surface-variant |

### 7. Topic briefing list — `.tp-briefing*`

Sidebar glass panel, list items with thumb 62×62 r10, cat label 9.5 uppercase, body 12.5.

### 8. Story entry — News / Daten / Hintergrund / Service

| Element | Notes |
|---------|--------|
| Sticky format header | glass strong, r18 |
| Post cards | r18, soft glass fill |
| Body text | 15 / 1.75 / on-surface 68–85% |
| Source chips | full radius, 11px |

### 9. Bottom tab bar — `.portal-tabbar`

Fixed bottom glass, 4 tabs (icon + label), active = primary.

### 10. AI FAB / chat — `.nxa-*`

Orb FAB + glass dialog, primary send button `#7B5CE5` / accent.

### 11. 3D topic bubbles (hub)

Not pure Figma components — document as **effect + color** styles:

- Palette: bubble/sky … bubble/lavender  
- Material: glass fluid + soft aura  
- Layout: desktop 2 rows; mobile 2-col large grid  

---

## Page templates (frames)

| Frame | Route | Key regions |
|-------|-------|-------------|
| Hub | `/nexus/nexus.html` | Pill bar · brand · bubble stage · AI FAB |
| Topic | `/nexus/topic.html` | Brand/close chrome · briefing rail · hero frame |
| Category | `/nexus/category.html` | Pill bar · hero · flip grid |
| Story | `/nexus/story-entry.html` | Nav · sidebar · article · sticky format |

**Breakpoints (from code):**

- Mobile: ≤599 / ≤640 / ≤720  
- Desktop: default, max content 1360  

---

## Figma page structure (suggested)

```
📘 Nexus DS
  01 Foundations
    Colors · Glass · Radius · Type · Shadows · Motion
  02 Components
    App bar · Buttons · Chips · Cards · Lists · Tabs · FAB
  03 Patterns
    Hub · Topic · Story · Flip card
  04 Examples
    Dark default · Light theme
```
