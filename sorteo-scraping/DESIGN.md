---
name: Sorteo de penales · Web scraping ético
description: Una entrada de estadio que se llena, se patea y vuelve sellada con el cupón.
colors:
  noche: "#0b1030"
  noche-2: "#141a46"
  papel: "#f3f1ea"
  papel-2: "#e9e5d8"
  papel-3: "#fbfaf6"
  tinta: "#15172d"
  tinta-2: "#4b4e66"
  linea: "#cdc7b6"
  oro: "#f5c518"
  oro-tinta: "#8a6200"
  rojo-sello: "#d40d0d"
  error: "#b3261e"
  tenue: "#c6c9ea"
typography:
  display:
    fontFamily: "Archivo Black, Arial Narrow, sans-serif"
    fontSize: "clamp(29px, 8.4vw, 38px)"
    fontWeight: 400
    lineHeight: 1.02
    letterSpacing: "-0.02em"
  display-price:
    fontFamily: "Archivo Black, Arial Narrow, sans-serif"
    fontSize: "clamp(42px, 13vw, 62px)"
    fontWeight: 400
    lineHeight: 0.9
    letterSpacing: "-0.03em"
    fontFeature: "tnum"
  headline:
    fontFamily: "Archivo Black, Arial Narrow, sans-serif"
    fontSize: "24px"
    fontWeight: 400
    lineHeight: 1.1
    letterSpacing: "-0.015em"
  title:
    fontFamily: "Archivo Black, Arial Narrow, sans-serif"
    fontSize: "21px"
    fontWeight: 400
    lineHeight: 1.1
    letterSpacing: "-0.01em"
  body:
    fontFamily: "system-ui, -apple-system, Segoe UI, Roboto, sans-serif"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "system-ui, -apple-system, Segoe UI, Roboto, sans-serif"
    fontSize: "15px"
    fontWeight: 650
    lineHeight: 1.5
  data:
    fontFamily: "Plex Mono, ui-monospace, SF Mono, Menlo, monospace"
    fontSize: "12px"
    fontWeight: 700
    lineHeight: 1.4
    letterSpacing: "0.04em"
  data-code:
    fontFamily: "Plex Mono, ui-monospace, SF Mono, Menlo, monospace"
    fontSize: "21px"
    fontWeight: 700
    lineHeight: 1.1
    letterSpacing: "0.04em"
rounded:
  mark: "6px"
  sm: "10px"
  md: "12px"
  lg: "14px"
  ticket: "18px"
  seal: "50%"
spacing:
  xxs: "4px"
  xs: "6px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "22px"
components:
  ticket:
    backgroundColor: "{colors.papel}"
    textColor: "{colors.tinta}"
    rounded: "{rounded.ticket}"
    padding: "22px"
  button-primary:
    backgroundColor: "{colors.oro}"
    textColor: "{colors.tinta}"
    typography: "{typography.title}"
    rounded: "{rounded.lg}"
    padding: "0 20px"
    height: "56px"
    width: "100%"
  input:
    backgroundColor: "{colors.papel-3}"
    textColor: "{colors.tinta}"
    rounded: "{rounded.md}"
    padding: "0 14px"
    height: "52px"
  aim-option:
    backgroundColor: "{colors.papel-3}"
    textColor: "{colors.tinta}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    padding: "12px 6px 10px"
    height: "76px"
  aim-option-active:
    backgroundColor: "{colors.papel-2}"
  button-outline:
    textColor: "{colors.tinta}"
    typography: "{typography.label}"
    rounded: "{rounded.sm}"
    padding: "0 14px"
    height: "44px"
  code-slip:
    backgroundColor: "{colors.papel-3}"
    textColor: "{colors.tinta}"
    typography: "{typography.data-code}"
    rounded: "{rounded.md}"
    padding: "12px 12px 12px 16px"
  seal:
    textColor: "{colors.rojo-sello}"
    rounded: "{rounded.seal}"
    size: "158px"
  seal-gratis:
    textColor: "{colors.oro-tinta}"
    rounded: "{rounded.seal}"
    size: "158px"
  seal-badge:
    textColor: "{colors.rojo-sello}"
    rounded: "{rounded.seal}"
    size: "clamp(70px, 20vw, 84px)"
  notice:
    backgroundColor: "{colors.papel-2}"
    textColor: "{colors.tinta}"
    rounded: "{rounded.md}"
    padding: "12px 14px"
---

# Design System: Sorteo de penales · Web scraping ético

## Overview

**Creative North Star: "La entrada sellada"**

The whole page is one stadium ticket lying on a night pitch. Bone-colored paper sits over the navy of the flyer; the penalty photo fades into that navy at the top, and the white display title rides the seam between photo and paper. The ticket has a header (price, discount seal, ticket data) and a stub cut off by a die-cut line. The stub changes in place: form, then the goal, then the stamped coupon. Nothing leaves the ticket.

Density is low and single-column, phone first (max 460px wide even on desktop). Every surface is either night or paper; gold is the only light that is allowed to shine, and red exists only as ink. Depth is physical, not interface-like: the paper casts a long soft shadow on the night, the gold button has a pressed lip, the seal is an inked double ring.

Motion is short and physical: things land (shrinking from 1.5x, or 1.7x with a tilt for the seal) and settle with a fast-out curve. Under reduced motion everything resolves instantly.

**Key Characteristics:**
- One paper ticket on a night field; no cards, no chips, no hero stats.
- Die-cut line with two half-moon notches that bite the ticket edge.
- Circular, tilted (-12deg) ink seal with a double ring.
- Archivo Black for every display moment; Plex Mono only for ticket data.
- Gold carries exactly one action per step.

## Colors

Two grounds (night and bone paper), one light (gold), one ink (seal red).

### Primary
- **Gold Floodlight** (oro): the single action button per step, the word «ético» in the title, text selection and the focus ring. Never used as text on paper.
- **Gold Ink** (oro-tinta): gold when it has to be read on paper: the big S/ 10 price, the GRATIS seal, the input caret and the button's shadow tint.

### Secondary
- **Seal Red** (rojo-sello): ink only. The discount seals, the strike line through the old price and red confetti. Never a fill, never a button.

### Neutral
- **Stadium Night** (noche): the page ground, the notch holes, the goal scene frame and the bottom of the photo fade.
- **Upper Night** (noche-2): the sky band of the goal illustration only.
- **Bone Paper** (papel): the ticket itself, and the inner ring gap of the seal.
- **Worn Paper** (papel-2): pressed states and the inline notice.
- **Fresh Paper** (papel-3): the fill of fields, aim options, the code slip and the mute toggle, slightly lighter than the ticket so they read as inserts.
- **Ticket Ink** (tinta): primary text on paper and text on gold.
- **Faded Ink** (tinta-2): secondary text on paper, ticket data labels, the struck old price.
- **Perforation** (linea): field borders, the die-cut dashes and the code slip's dashed edge.
- **Night Mist** (tenue): footer links on night.
- **Error Red** (error): form error text only; deliberately duller than the seal so an error never looks like a prize.

### Named Rules
**The One Light Rule.** Gold Floodlight appears once per step as a surface (the button) and once in the title. A second gold surface competes with the action.

**The Ink Not Paint Rule.** Seal Red is a stroke color: rings, strike lines, seal type. It never fills an area.

## Typography

**Display Font:** Archivo Black (with Arial Narrow, sans-serif), self-hosted, weight 400 only.
**Body Font:** system-ui stack.
**Label/Mono Font:** IBM Plex Mono 700, self-hosted as «Plex Mono».

**Character:** a heavy grotesk that reads like stadium signage, set tight, against a plain system body that stays out of the way; the mono is the ticket's printed data, like a seat and gate stamp.

### Hierarchy
- **Display** (400, clamp 29–38px, 1.02, -0.02em): the workshop title in white on the photo seam, balanced wrap; the key word in gold.
- **Display price** (400, clamp 42–62px, 0.9, -0.03em, tabular): the S/ 10 price in Gold Ink; the old price sits beside it at 22px, struck in red.
- **Headline** (400, 24px, 1.1): the coupon message under the seal.
- **Title** (400, 19–21px, 1.1): the aim question and the button label (19px).
- **Result** (400, clamp 30–44px, 1, white with soft shadow): GOL over the goal scene.
- **Body** (400, 16px, 1.5): offer line, greeting, payment line; secondary copy in Faded Ink at 14px.
- **Label** (650, 15px): field labels, aim options, copy button.
- **Data** (Plex Mono 700, 12px, 0.04em, uppercase): ticket data rows (time, closing). In seals at 9–11px with 0.1–0.14em tracking; the coupon code at 21px.

### Named Rules
**The Printed Data Rule.** Plex Mono is only for what a ticket printer would print: times, codes, the +51 prefix and the seal's small line. Never for sentences or labels.

**The Single Weight Rule.** Archivo Black is used at its one weight; hierarchy comes from size and tracking, not from bolding or adding a second display face.

## Layout

A single centered column, `min(100%, 460px)` with 16px side padding and safe-area bottom padding. The penalty photo breaks out to full viewport width at the top (clamp 220–420px tall on phones, min(40vh, 360px) at 720px and up, with a re-aimed focal point) and fades into night. The display title is pulled up 96px into the photo; the ticket follows directly below.

Inside the ticket, header and stub both use 22px horizontal padding (header 22/18, stub 18/22). Vertical rhythm steps through 4, 6, 8, 12, 14, 16, 18 and 22px: 12–16px between blocks, 14px after each field, 6px from label to field. Ticket data is a two-column grid (label left, value right). Aim options are a three-up grid with 8px gaps. The footer is a centered stack 22px below the ticket.

## Elevation & Depth

Depth is material: paper on a night surface. Only the ticket, the gold button and the goal scene cast shadows, and all are soft and long, never hard offset. The seal has no shadow; its depth is the inset double ring.

### Shadow Vocabulary
- **Paper on night** (`box-shadow: 0 28px 50px -22px rgba(0,0,0,.7), 0 2px 6px rgba(0,0,0,.3)`): the ticket only.
- **Gold lip** (`box-shadow: 0 10px 18px -10px rgba(138,98,0,.9), inset 0 -3px 0 rgba(0,0,0,.12)`): the primary button; on press it shrinks and the button moves down 2px.
- **Scene inset** (`box-shadow: 0 10px 22px -14px rgba(0,0,0,.6)`): the goal illustration frame.
- **Ink ring** (`box-shadow: inset 0 0 0 4px papel, inset 0 0 0 5.5px currentColor`): the seal's inner ring.
- **Seam glow** (`text-shadow: 0 2px 14px rgba(11,16,48,.75)`): white display type over photography.

### Named Rules
**The Paper Rule.** Inserts inside the ticket (fields, options, code slip) are flat; they separate by a lighter paper and a 1.5–2px Perforation border, not by shadow.

## Shapes

The ticket has generously rounded corners (18px) and is clipped so the die-cut notches can bite it: two 24px night circles centered on the dashed 2px Perforation line, set 31px outside the line's 18px inset. Inside, fields and options use 12px, the button and scene 14px, the copy button 10px, the brand mark 6px. Seals and the mute toggle are full circles. Dashed borders are native to this world: the die-cut line and the code slip's 2px dashed edge (a tear-off coupon).

## Components

### Buttons
Heavy, gold and pressed like a turnstile token.
- **Shape:** gently rounded (14px), full width, at least 56px tall.
- **Primary:** Gold Floodlight with Ticket Ink, Archivo Black 19px, optional 24px stroke icon with a 10px gap.
- **Hover / Focus:** brightness 1.04 and a deeper lip; focus ring 3px in Ticket Ink (gold on gold would vanish); active moves 2px down; disabled desaturates to 0.75 opacity with a progress cursor.
- **Outline (Copy):** transparent with a 1.5px Ticket Ink border, 10px radius, 44px tall, label weight; pressed fills Worn Paper.

### Inputs / Fields
- **Style:** Fresh Paper fill, 1.5px Perforation border, 12px radius, 52px tall, 17px system type, Gold Ink caret; placeholder #6b6d82.
- **Focus:** border goes Ticket Ink plus a 3px gold halo (`0 0 0 3px rgba(245,197,24,.6)`).
- **Phone:** a Plex Mono «+51» prefix sits outside the field with a 10px gap.
- **Error:** a 15px/600 Error Red line under the form that collapses when empty.

### Aim options
Three equal Fresh Paper tiles (12px radius, 76px tall) with a 26px stroke arrow over a 15px label. Hover darkens the border to Ticket Ink; press scales to 0.97 on Worn Paper; disabled at 0.5 opacity.

### Seal (signature)
A circular ink stamp tilted -12deg: 3px ring plus an inner hairline ring separated by a paper gap. Content is Archivo Black (figure) over a tiny tracked Plex Mono line. Badge size (70–84px) sits beside the price in the header; coupon size (158px, 46px figure) crowns the stub. The prize seal arrives with the stamp motion (scale 1.7 and -26deg with a 3px blur, landing at 1 and -12deg in 0.55s on the fast-out curve). The GRATIS variant switches to Gold Ink and a 30px word.

### Die-cut line (signature)
A 2px dashed Perforation rule between header and stub, with the two night notches. It appears once per ticket, between the offer and the action.

### Code slip
A tear-off insert: Fresh Paper, 2px dashed Perforation edge, 12px radius; a 13px Faded Ink caption over the code in Plex Mono 21px, with the Copy button on the right.

### Notice
A Worn Paper strip (12px radius, 12/14px padding, 15px text) for state messages inside the stub, such as «el sorteo ya cerró».

### Mute toggle
A 44px Fresh Paper circle with a Perforation border and a 22px stroke speaker; `aria-pressed` swaps the waves for a cross.

## Do's and Don'ts

### Do:
- **Do** keep everything on one ticket: header with price, seal and data; die-cut line; one stub whose content swaps in place.
- **Do** give each step exactly one Gold Floodlight button, full width and at least 56px tall.
- **Do** use Gold Ink (not Gold Floodlight) whenever gold must be read on paper.
- **Do** tilt seals -12deg and land them with the fast-out curve `cubic-bezier(.16, 1, .3, 1)`.
- **Do** set ticket data in Plex Mono 700 uppercase, labels in Faded Ink and values in Ticket Ink, right-aligned and tabular.
- **Do** respect reduced motion: animations and transitions collapse to 0.01ms.

### Don't:
- **Don't** fill areas with Seal Red; it is ink for rings, strikes and seal type only.
- **Don't** add a second display face or bold Archivo Black; size and tracking carry the hierarchy.
- **Don't** use Plex Mono for sentences, labels or headings.
- **Don't** put cards, chips, stat tiles or a hero band around the ticket; the ticket is the only container.
- **Don't** give inserts inside the ticket drop shadows or hard offset shadows; they are flat paper.
- **Don't** load fonts or scripts from third parties; the strict CSP allows only self-hosted assets.
