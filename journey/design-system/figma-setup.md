# Figma setup checklist — Nexus DS

## A. File setup (15 min)

- [ ] New Figma file: **Nexus Design System**
- [ ] Pages: `Foundations` · `Components` · `Patterns` · `Cover`
- [ ] Install **Poppins** (or use Google Fonts in Figma)
- [ ] Install plugin **Tokens Studio for Figma**

## B. Tokens

- [ ] Import `tokens.studio.json`
- [ ] Enable set **global** (dark)
- [ ] Create Figma styles from tokens:
  - [ ] Colors → Color styles
  - [ ] fontSizes + weights + families → Text styles
  - [ ] boxShadow → Effect styles
  - [ ] radius → as number variables
- [ ] Add collection **Light** from set `light` (theme switch)

## C. Foundations page

Frames to build:

1. **Color** — swatches: brand, semantic, glass, bubble palette, atmosphere  
2. **Glass material** — sample cards soft / default / strong  
3. **Radius** — xs → full  
4. **Type ramp** — kicker, body, title, display  
5. **Elevation** — glass, glass-lg, cta  
6. **Spacing** — 4–48 scale  

Background of foundations: `pageBase` `#05060f`.

## D. Components (auto-layout)

Build as components with variants:

| Component | Variants |
|-----------|----------|
| Icon button | default / brand / hover |
| Pill app bar | hub / story / scrolled |
| Chip | idle / active |
| Glass card | soft / default / strong |
| Flip card | front / back |
| List item (briefing) | idle / active |
| Tab bar item | idle / active |
| FAB AI | default |
| Source chip | default |
| Button CTA | primary / glass |

Use **auto-layout** + variables for padding/radius/fill.

## E. Patterns

Full-width frames (Desktop 1440 + Mobile 390):

1. Hub — header + brand + bubble stage placeholder  
2. Topic — chrome + briefing + hero  
3. Category — flip grid  
4. Story entry — nav + sidebar + article  

## F. Hand-off notes

- Document glass blur as **effect note** (Figma background blur ≈ 28)
- 3D bubbles = illustration / Lottie / video placeholder, not UI components  
- Prose rule: **never mid-sentence truncation** in product copy (code enforces this)

## G. Optional plugins

- **Variables** (native) after Tokens Studio push  
- **Contrast** for a11y on light theme  
- **Iconify** / Material Symbols for icon set  
