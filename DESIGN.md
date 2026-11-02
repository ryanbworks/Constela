---
name: Constela
description: Segundo Cérebro. A private catalogue of the people in one life, drawn as a star atlas.
colors:
  ground: "#0f1a33"
  rail: "#0b1428"
  surface: "#14213d"
  surface-2: "#1a2a4b"
  surface-3: "#22345a"
  line: "#263a62"
  line-soft: "#1b2b4b"
  grid: "rgba(157, 184, 255, 0.07)"
  text: "#f1ecdf"
  text-2: "#c3cadc"
  text-3: "#93a0bd"
  star: "#f1ecdf"
  gold: "#f2c66d"
  gold-ink: "#1c1505"
  gold-soft: "rgba(242, 198, 109, 0.14)"
  friend: "#9db8ff"
  family: "#f2c66d"
  work: "#ee9566"
  romantic: "#d4a6f5"
  acquaint: "#a3afc6"
  other: "#7fd1c2"
  danger: "#ff8a8f"
  danger-soft: "rgba(255, 138, 143, 0.12)"
  ok: "#8fd6b0"
  overlay: "rgba(4, 9, 22, 0.66)"
typography:
  display:
    fontFamily: "Jost Variable, Segoe UI, system-ui, sans-serif"
    fontSize: "30px"
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: "-0.01em"
  headline:
    fontFamily: "Jost Variable, Segoe UI, system-ui, sans-serif"
    fontSize: "19px"
    fontWeight: 600
    lineHeight: 1.3
    letterSpacing: "-0.01em"
  title:
    fontFamily: "Jost Variable, Segoe UI, system-ui, sans-serif"
    fontSize: "17px"
    fontWeight: 600
    lineHeight: 1.4
    letterSpacing: "-0.01em"
  body:
    fontFamily: "Jost Variable, Segoe UI, system-ui, sans-serif"
    fontSize: "15.5px"
    fontWeight: 400
    lineHeight: 1.5
  body-small:
    fontFamily: "Jost Variable, Segoe UI, system-ui, sans-serif"
    fontSize: "13.5px"
    fontWeight: 400
    lineHeight: 1.45
  label:
    fontFamily: "JetBrains Mono Variable, ui-monospace, Cascadia Mono, Consolas, monospace"
    fontSize: "11px"
    fontWeight: 500
    letterSpacing: "0.12em"
  stamp:
    fontFamily: "JetBrains Mono Variable, ui-monospace, Cascadia Mono, Consolas, monospace"
    fontSize: "10.5px"
    fontWeight: 600
    letterSpacing: "0.1em"
  numeral:
    fontFamily: "JetBrains Mono Variable, ui-monospace, Cascadia Mono, Consolas, monospace"
    fontSize: "19px"
    fontWeight: 500
    lineHeight: 1
    fontFeature: "tnum"
rounded:
  stamp: "5px"
  tag: "7px"
  item: "8px"
  ctl: "10px"
  panel: "14px"
  sheet: "18px"
  full: "999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "24px"
  2xl: "32px"
  graticule: "96px"
components:
  button-primary:
    backgroundColor: "{colors.gold}"
    textColor: "{colors.gold-ink}"
    rounded: "{rounded.ctl}"
    padding: "0 16px"
    height: "40px"
  button-secondary:
    backgroundColor: "{colors.surface-2}"
    textColor: "{colors.text}"
    rounded: "{rounded.ctl}"
    padding: "0 16px"
    height: "40px"
  button-secondary-hover:
    backgroundColor: "{colors.surface-3}"
  button-ghost:
    textColor: "{colors.text-2}"
    rounded: "{rounded.ctl}"
    padding: "0 16px"
    height: "40px"
  button-ghost-hover:
    backgroundColor: "{colors.surface-2}"
    textColor: "{colors.text}"
  button-danger:
    backgroundColor: "{colors.danger-soft}"
    textColor: "{colors.danger}"
    rounded: "{rounded.ctl}"
    padding: "0 16px"
    height: "40px"
  capture-fab:
    backgroundColor: "{colors.gold}"
    textColor: "{colors.gold-ink}"
    rounded: "{rounded.full}"
    size: "52px"
  input:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    rounded: "{rounded.ctl}"
    padding: "0 12px"
    height: "44px"
  panel:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.panel}"
  nav-item:
    textColor: "{colors.text-2}"
    rounded: "{rounded.ctl}"
    padding: "0 12px"
    height: "40px"
  nav-item-active:
    backgroundColor: "{colors.surface-2}"
    textColor: "{colors.text}"
  tag:
    backgroundColor: "{colors.surface-2}"
    textColor: "{colors.text}"
    rounded: "{rounded.tag}"
    padding: "2px 8px"
  stamp-interpretation:
    textColor: "{colors.gold}"
    typography: "{typography.stamp}"
    rounded: "{rounded.stamp}"
    padding: "1px 6px"
  stamp-conflict:
    textColor: "{colors.danger}"
    typography: "{typography.stamp}"
    rounded: "{rounded.stamp}"
    padding: "1px 6px"
---

# Design System: Constela

## Overview

**Creative North Star: "Carta Celeste"**

Constela is a planetarium star atlas of one person's social world. Every person is a star whose magnitude is how much is known about them (memory count), categories are constellations, and relationship types are spectral colours. The night edition (default) is a midnight-blue enamel ground with porcelain star-white text and a faint coordinate graticule; the printed edition (light) is atlas paper with ink-black stars and a blue graticule. Both editions are driven by the same custom properties swapped on `data-theme`, so every rule below applies to both.

The interface is an operating tool, not a showpiece: dense, time-ordered, legible at 360px. The atlas world lives in a few load-bearing devices (magnitude dots wherever a person appears, the graticule on chart surfaces only, mono catalogue labels and fact codes, dashed stamps for unconfirmed status) while the chrome stays quiet: tonal navy layers, hairline borders, one gold action colour. The direction explicitly refuses the category default of a flat dark app with one violet accent and a glowing node graph: stars are crisp dots, never halos.

**Key Characteristics:**
- Midnight-blue tonal layering (ground, rail, three surface steps) with hairline borders instead of shadows.
- Gold is the single action and attention colour; the spectral palette is reserved for relationship meaning.
- Magnitude dots (6 to 14px) mark every person; brighter means better known.
- One geometric sans (Jost) for reading, one mono (JetBrains Mono) for catalogue labels, dates, counts and fact codes.
- Solid means confirmed, dashed means not yet confirmed: on stamps, edges and chart lines alike.
- Dark by default; light is a complete, equal edition, not an afterthought.

## Colors

A cool midnight-navy ramp carrying warm porcelain text, one warm gold for action, and a six-hue spectral set that only ever encodes relationship type.

### Primary
- **Lantern Gold** (`gold`): the one action colour. Fills the primary button, the Registrar memória button in the rail, the central capture button on the mobile bar, the skip link, text selection and the focus ring; tints the review badge (`gold-soft`) and marks interpretation stamps, favourites, important memories and fact-code chips. Text on a gold fill is always `gold-ink`, never white.

### Secondary (spectral, relationship types only)
- **Blue-White Friend** (`friend`): friendship edges and filters; also the dashed suggestion stamp.
- **Family Gold** (`family`): family edges. Intentionally shares the gold value; the star system's warmest light is family.
- **Ember Orange** (`work`): work edges; the dashed border of a dislike tag.
- **Lilac** (`romantic`): romantic edges.
- **Slate** (`acquaint`): acquaintance edges.
- **Nebula Teal** (`other`): uncategorised relationships.

### Tertiary (status)
- **Coral Alert** (`danger`, `danger-soft`): conflicts, destructive confirmation, error states and toasts. Destructive buttons are a soft coral wash with coral text, never a solid red block.
- **Signal Mint** (`ok`): AI-ready status dot only.

### Neutral
- **Enamel Ground** (`ground`): page background; the sticky top bar uses it at 90% with backdrop blur.
- **Deep Rail** (`rail`): desktop side rail, chat side panel, mobile bottom bar (95% with blur), sky strip and map chart beds.
- **Surface steps** (`surface`, `surface-2`, `surface-3`): panels and fields; hover and active nav; avatar initials and scrollbar thumbs. Each step is about 4 OKLCH lightness points lighter.
- **Hairlines** (`line`, `line-soft`): `line` for interactive borders (fields, buttons, dialogs); `line-soft` for passive dividers (panels, list rows, rail edges).
- **Porcelain** (`text`, `star`): primary text and star dots, the same warm off-white so people and words read as one light.
- **Mist** (`text-2`) and **Dusk** (`text-3`): secondary text; meta text, placeholders and catalogue labels.
- **Graticule** (`grid`): the 1px coordinate lines at 7% blue.
- **Overlay** (`overlay`): scrim behind dialogs and sheets.

**Printed edition (light).** The same tokens remap to atlas paper: ground #f3f5f9, rail #e8ecf4, surface #ffffff, surface-2 #eef1f7, surface-3 #e1e7f1, line #cfd7e5, line-soft #e2e7f0, text and star #111a2e, text-2 #334061, text-3 #55617f, gold #e9b14a, friend #2f5ac4, family #9a6a0c, work #b8501f, romantic #8743bb, acquaint #5e6a85, other #1f8273, danger #c22d3a, ok #1d7a4c, grid rgba(43, 79, 168, 0.08). In print the spectral hues deepen to ink strength, and family splits away from gold into a dark ochre so it stays legible as a line colour.

### Named Rules
**The One Lantern Rule.** Gold is the only action colour. A screen has one gold-filled control at a time (the primary action or the capture button); every other gold use is a small mark (stamp, star, badge, code chip).

**The Spectral Meaning Rule.** Friend, work, romantic, acquaint and other appear only where they encode a relationship type (edges, filter swatches, legend). They are never decoration, button fills or section accents.

**The Ink-On-Gold Rule.** Anything drawn on a gold fill uses `gold-ink`, in both editions.

## Typography

**Body Font:** Jost Variable (with Segoe UI, system-ui, sans-serif), self-hosted via @fontsource
**Label/Mono Font:** JetBrains Mono Variable (with ui-monospace, Cascadia Mono, Consolas, monospace), self-hosted via @fontsource

**Character:** Jost's geometric, planetarium-signage sans carries all reading and headings; JetBrains Mono is the atlas's catalogue hand, used for anything that is a code, a count or a date. There is no separate display face: headings are Jost at weight 600 with a slight negative track.

### Hierarchy
- **Display** (600, 26px mobile / 30px from 640px, leading-tight, -0.01em): page titles in the page header only.
- **Headline** (600, 19px desktop dialog / 18px mobile sheet): dialog, sheet and confirm titles.
- **Title** (600, 17px): section titles, empty-state titles.
- **Body** (400, 15.5px base, 1.5; 15px in controls and lists, relaxed leading for memory text): reading text, capped at 60 to 65ch.
- **Body small** (13.5px for field labels and secondary lines, 13px for meta rows and hints).
- **Label** (mono 500, 11px, 0.12em, uppercase, `text-3`): catalogue labels that name a block of data (Ficha, Anotações, Relações, Constelações, Registrado / Novo, month under a date), shrinking to 10px under dates and the wordmark.
- **Stamp** (mono 600, 10.5px, 0.1em, uppercase): fact-status stamps.
- **Numeral** (mono 500, 19px, leading 1, tabular): the day in the fixed date column; counts, badges, kbd hints and fact codes (F1, F2) use the same mono at 11 to 13px.

### Named Rules
**The Catalogue Hand Rule.** Mono is for codes, counts, dates and the short uppercase label that names a data block. Never set sentences, buttons or page titles in mono.

**The Tabular Date Rule.** Dates in lists sit in a fixed 52px column with tabular numerals, so time reads as a straight vertical.

## Layout

Desktop (1024px and up) is a three-column app shell: a 240px sticky rail, a fluid main column, and an optional 400px sticky chat panel. Below 1024px the rail becomes a 64px fixed bottom bar (max 576px wide, five slots, the capture button raised 20px out of the centre slot) and secondary destinations move into a Menu sheet. A 56px sticky top bar holds the search field (max 448px, Ctrl K hint) and, on desktop, the AI status dot.

Main content pads 16px on mobile, 24px from 640px, 32px from 1024px, with bottom padding clearing the mobile bar plus safe-area inset. Page content is capped at 920 to 1280px depending on density (1180px for list pages). Spacing follows a 4px base, with 8, 12, 16 and 24px doing almost all the work; list rows breathe at 12px vertical. Every action must remain reachable at 360px.

The graticule is a 96px square grid of 1px lines in `grid`, appearing only on chart surfaces (the dashboard sky strip, 200px tall / 240px from 640px, and the full map).

### Named Rules
**The Chart-Only Graticule Rule.** The coordinate grid marks a sky chart. It never backs ordinary pages, panels or forms.

## Elevation & Depth

Constela is flat and tonal. Depth at rest comes from stepping navy lightness (rail darker than ground, surfaces lighter) and hairline borders. A single shadow exists and is reserved for things that float above the page; translucent chrome (top bar, bottom bar, map panels) adds a light backdrop blur.

### Shadow Vocabulary
- **Float** (`box-shadow: 0 18px 40px -18px rgba(2, 6, 18, 0.75)`; print edition `0 18px 40px -20px rgba(17, 26, 46, 0.35)`): dialogs, confirm dialogs, toasts, map popovers and focus card, map controls, the mobile capture button.

### Named Rules
**The Grounded-At-Rest Rule.** Panels, cards, rows and inputs carry no shadow. Shadow means "this floats over the page".

**The Crisp Star Rule.** Stars are solid dots with no blur, glow or halo. Selection is a 2px gold ring offset 3px from the dot, not a bloom.

## Shapes

Softly rounded rectangles for chrome, perfect circles for anything that is a star or a person. Radii step by role: 5px stamps and edge labels, 7px tags, 8px menu items, 10px controls (buttons, inputs, nav items), 14px panels and dialogs, 18px top corners on mobile sheets, full round for stars, avatars, badges and the capture button. Borders are 1px hairlines; dashed borders are semantic (unconfirmed, suggestion, dislike, empty, constellation group), never decorative.

### Named Rules
**The Dashed-Means-Unconfirmed Rule.** A dashed stroke says "not yet confirmed or not yet filled": interpretation and suggestion stamps, unconfirmed relationship edges (5 5 on the map, 3 4 on the strip), empty states. Confirmed things are solid.

## Components

### Buttons
Quiet, compact and tactile; gold is spent only on the primary.
- **Shape:** gently rounded (10px), heights 32 / 40 / 48px for sm / md / lg with 12 / 16 / 20px side padding.
- **Primary:** gold fill, gold-ink text, weight 600; hover brightens 5%, active dims 5%.
- **Secondary (default):** surface-2 fill, 1px `line` border, text; hover steps to surface-3.
- **Ghost:** no fill, text-2; hover lifts to text on surface-2. Used for icon buttons and Cancel.
- **Danger:** danger-soft wash, danger text, 30% danger border.
- **States:** 150ms colour/filter transitions; disabled at 50% opacity; loading swaps the icon for a spinner. Focus is the global 2px gold outline, 2px offset.

### Stamps (signature)
Ticket-wallet stamps for fact status. Mono 10.5px uppercase, 5px radius, 1px border. Confirmed is discreet (`line` border, text-3); interpretation is dashed gold; suggestion is dashed friend blue; conflict is solid danger.

### Chips / Tags
- **Default:** surface-2 fill, text, 7px radius, 14px text.
- **Muted:** transparent with `line` border, text-2.
- **Dislike:** dashed work-orange border at 70%.

### Cards / Containers
- **Corner Style:** 14px.
- **Background:** surface, with a `line-soft` hairline.
- **Shadow Strategy:** none at rest (see Elevation).
- **Empty state:** dashed `line` border, a three-dot mini constellation, title, 60ch copy, optional action.
- **Error state:** danger-soft wash with 40% danger border.

### Inputs / Fields
- **Style:** surface fill, 1px `line` border, 10px radius, 44px tall, 16px text on mobile (prevents zoom) and 15px from 640px; placeholder in text-3; caret in gold.
- **Focus:** border turns gold with a 2px gold ring at 25%.
- **Error:** 13px danger message under the field; hints in text-3.

### Navigation
- **Desktop rail:** rail background, wordmark with a five-star constellation mark, full-width gold Registrar memória button with an N kbd hint, then 40px nav items (15px, text-2; hover surface; active surface-2 with text and weight 500). Review count is a mono gold-soft pill.
- **Mobile bottom bar:** five slots, 22px icons over 11.5px labels; active is gold, idle text-3; the central 52px gold circle is the capture action and the only floating element in the bar.

### Magnitude Dot (signature)
Every person carries a star dot sized by magnitude: 20+ memories = mag 1 (14px), 10+ = 2 (12px), 5+ = 3 (10px), 2+ = 4 (8px), 1 = 5 (6.5px), none = 6 (6px hollow ring in text-3). On avatars it sits bottom-right in a ground-coloured collar; on the map it renders at 1.6x.

### Sky Chart and Focus Mode (signature)
Chart beds are rail with the graticule. Edges are straight lines in their spectral colour at 55% opacity, 1.2 to 1.3px, dashed when unconfirmed. Focus mode lights the selected star's lines to 100% at 2.4px, keeps neighbours at full text, and dims everything else (nodes to 25%, edges to 12%) without moving or shrinking the network. Constellation groups are dashed full-round pills with a mono label and count. Transitions use 240ms expo-out.

### Fact Codes
AI answers cite facts as mono chips (F1, F2) with a 50% gold border and 5px radius; each opens a popover with a catalogue label and the cited fact text.

### Sheets and Dialogs
Desktop: centred dialog, 14px radius, `line` border, float shadow, 6vh from top, scrim with 2px blur, 160ms fade. Mobile: bottom sheet with 18px top corners and a drag handle, footer buttons stretching full width. Toasts rise 10px over 220ms expo-out.

## Do's and Don'ts

### Do:
- **Do** show a magnitude dot wherever a person appears (lists, avatars, strip, map).
- **Do** reserve gold fills for the single primary action on a screen and the capture button; set `gold-ink` on gold.
- **Do** encode relationship type only through the spectral tokens, and dash anything unconfirmed.
- **Do** set dates, counts, badges and fact codes in JetBrains Mono with tabular numerals.
- **Do** keep panels flat (surface + `line-soft` hairline); give the float shadow only to overlays.
- **Do** honour both editions by using tokens, never literal hex, and keep motion within 150 to 240ms with the expo-out curve; reduced motion collapses it.

### Don't:
- **Don't** add glow, blur halos or gradients to stars or edges; stars are crisp dots.
- **Don't** put the graticule behind ordinary pages, forms or panels.
- **Don't** introduce a violet single-accent theme or a second action colour.
- **Don't** use spectral relationship colours as decoration or section accents.
- **Don't** set sentences, buttons or page titles in mono, and don't stack a mono label above a heading as a kicker; the catalogue label is the block's heading, not an ornament on one.
- **Don't** use light-edition gold (#e9b14a) as text or a thin stroke on paper; it is a fill colour there.
- **Don't** load fonts or assets from external CDNs; everything is self-hosted.
