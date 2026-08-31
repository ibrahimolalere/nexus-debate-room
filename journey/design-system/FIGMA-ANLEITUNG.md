# Nexus in Figma anlegen — Schritt für Schritt

Du legst das Design System **selbst in Figma** an. Die Dateien hier sind die Vorlage aus dem Code.

---

## Vorbereitung (5 Min)

1. **Figma** öffnen → **New design file** → Name: `Nexus Design System`
2. Plugin installieren: [**Tokens Studio for Figma**](https://www.figma.com/community/plugin/843461159747178978)
3. Font **Poppins** in Figma verfügbar machen (Google Fonts)
4. Optional parallel öffnen:
   - Datei im Browser: `design-system/figma-reference.html`  
     (Doppelklick oder `open design-system/figma-reference.html`)
   - Das ist deine **visuelle Vorlage** zum Abgucken

---

## Schritt 1 — Tokens importieren

1. In Figma: Rechtsklick Canvas → **Plugins** → **Tokens Studio**
2. Im Plugin: **Settings / Sync** → **Import**
3. Datei wählen:  
   `Desktop/nexus-journey/design-system/tokens.studio.json`
4. Token-Sets:
   - `global` = Dark (Standard)
   - `light` = Light-Overrides
5. Oben im Plugin: **Styles & Variables** → **Create styles** / **Create variables**
   - Colors → Color styles **oder** Variables
   - Typography → Text styles
   - boxShadow → Effect styles
   - radius / spacing → Number variables

✅ Danach hast du die Palette aus dem Code in Figma.

---

## Schritt 2 — Foundations-Seite

Neue Page: **01 Foundations**

Lege Frames an (Background `#05060f`):

| Frame | Inhalt |
|-------|--------|
| Colors | Swatches: Brand, Semantic, Glass, Bubble |
| Glass | 3 Karten: Soft / Default / Strong |
| Radius | 8 · 12 · 16 · 20 · 24 · 28 · 32 · Full |
| Type | Kicker, Body, Title, Display (Poppins) |
| Spacing | 4–48 |
| Shadows | glass · glassLg · cta |

Tipp: `figma-reference.html` daneben halten und abmalen.

---

## Schritt 3 — Komponenten

Page: **02 Components**

Alles als **Component** mit **Auto Layout**:

1. **Icon button** — 40×40, full radius  
   Variants: `default` | `brand`
2. **Pill App Bar** — Höhe 52, full radius, glass  
   Slots: leading · title · chips · trailing
3. **Chip** — idle / active
4. **Glass Card** — soft / default / strong
5. **CTA Button** — primary fill `#219bef`
6. **Briefing list item** — thumb + kicker + text
7. **Source chip**
8. **Tab bar item**

Fills/Strokes/Radius an **Variables** binden (nicht hardcoden).

---

## Schritt 4 — Screens (Patterns)

Page: **03 Patterns**

| Frame | Größe | Inhalt |
|-------|-------|--------|
| Hub / Desktop | 1440×900 | Pill bar + Brand + Bubble-Platzhalter |
| Hub / Mobile | 390×844 | 2 große Bubbles pro Reihe |
| Topic | 1440 | Briefing + Hero |
| Story | 1440 | Nav + Sidebar + Article |

---

## Schritt 5 — Glass-Effekt in Figma

Figma hat kein 1:1 CSS `backdrop-filter`. So kommt es nah ran:

1. Fill: weiß **15%** Opacity (Default Glass)
2. Stroke: weiß **32%**, 1px
3. Effect → **Background blur** ~ **28**
4. Drop shadow: `0 10 36` black 38%
5. Optional Inner shadow: `0 1.5 0` white 26%

---

## Dateien im Repo

```
design-system/
  tokens.studio.json     ← in Tokens Studio importieren
  tokens.json            ← alternatives Format
  figma-reference.html   ← visuelle Vorlage (Browser)
  components.md          ← Specs aus dem Code
  figma-setup.md         ← Checkliste EN
  FIGMA-ANLEITUNG.md     ← diese Datei
  README.md
```

---

## Wenn du stecken bleibst

Sag mir z.B.:

- „Hilf mir nur bei den Color Styles“
- „Baue mir die Pill-Bar-Specs noch detaillierter“
- „Ich habe eine Figma-URL — prüfe ob Tokens passen“

Mit einer **Figma-File-URL** kann ich die Datei lesen und gegen den Code abgleichen — anlegen musst du die Frames in Figma selbst (API hier nur Lesen).
