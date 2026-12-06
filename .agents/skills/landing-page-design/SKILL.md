---
name: landing-page-design
description: Use when changing how a Meme Protocol page looks or moves (layout, type, spacing, radius, colour, motion, states) or its interface copy. Clean, simple pages with one memorable moment.
---

# Landing page design

One screen, one action: write or drag, get four memes. Every visual value follows these rules; the Serio palette and Libre Franklin stay as they are.

## Type

- One typeface: Libre Franklin Variable. No italics. Weight at most 700.
- Headings `text-wrap: balance`; body `text-wrap: pretty`, so no single word sits alone on the last line.
- The hero holds at most 680 px; break its lines where the thought breaks.
- Sentence case for headings and buttons.

## Spacing and shape

- Spacing steps only: 2, 4, 8, 12, 16, 24, 32, 40, 48, 64, 80, 96 px.
- Nested radius: when a shape sits inside another with a gap under 32 px, inner radius = outer radius − gap; below 2 px leave it square.
- A border goes all the way round or not at all.
- Backgrounds are flat: no gradients.

## Motion

- One curve, `cubic-bezier(0.22, 1, 0.36, 1)`, kept as `--ease`: 500 ms for position and layout, 200–300 ms for hover colour and opacity. No browser default curves.
- Animate `transform` and `opacity` only; never `top`, `left`, `width` or `height`.
- Entrances run once. Trigger them on load or with `IntersectionObserver`, never a raw scroll listener.
- The memorable moment is a word reveal: each word of a large statement rises 8 px and inks in from about 30% opacity, one after another in reading order, 60 ms apart.
- Under `prefers-reduced-motion`, show the final state at once.

## States

- Every control has hover, active (`scale(0.98)`), a visible focus ring and disabled.
- Errors say what failed and what to do next; confirmations are calm and specific. No exclamation marks.
- Never write "revolutionize", "supercharge", "cutting edge", "effortless", "next level" or "world class".

## Check

At 390 × 844 and 1280 × 820: no horizontal overflow, button text stays inside, the primary action is visible on the first screen.

## Credits

Adapted from `landing-page-design` in [elayadesign/ai-design-skills](https://github.com/elayadesign/ai-design-skills), MIT License, Copyright (c) 2026 Elaya, which credits [Leonxlnx/taste-skill](https://github.com/Leonxlnx/taste-skill), MIT License, Copyright (c) 2026 Leonxlnx.
