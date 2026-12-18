---
name: meme-protocol-design
description: Design and review Meme Protocol UI, interface copy, and prototypes in Claude Code or Claude Design, including mobile layout, accessibility, and the meme selection and copy flow. Use only for Meme Protocol design work.
---

# Meme Protocol design

Make it easy to express an intent with a meme. Keep the interface quiet so the images carry the personality.

## Start with the existing product

- Follow the owner's brief, the repo and brand rules, and the current product contract before applying this skill. If a preference here does not fit the approved flow, preserve the flow and flag the difference.

## Visual rules

- Keep the SERIO palette and Libre Franklin Variable. Reuse typography, spacing, radii, icons, and semantic colors from the app. Align related controls and use whitespace before adding borders. Add a token only for a recurring need. Do not import a new palette, font, design framework, or component catalogue.
- One strongest action per state. Let the input lead the composer and the meme grid lead the results. Keep optional tone, format, source details, and stats visually secondary without hiding required controls or attribution.
- Keep surfaces quiet. No decorative badges, hero blocks, carousels, marketing sections, gradients, or scroll reveals by default. Keep approved motion only where it helps explain a state; never gate content or actions behind animation. Respect reduced motion, including in GIF concepts.
- Use short, natural PL and EN copy. Reuse existing labels first. Say what happened and what to do next. Never invent engagement numbers, testimonials, licence claims, or proof. Use approved assets or neutral, clearly labelled placeholders.

## Preserve the main path

- Intent is the only mode (owner, 18 December 2026). Keep the existing composer and selection behavior unless asked to change them. A pointer gesture must not be the only way to complete the flow.
- Use a discreet, clearly named source/rights entry. The source page and the media file are not interchangeable. Do not remove required attribution or paint the SERIO mark onto third-party artwork.
- Design loading, no match, unavailable media, failed copy, and success states that say what actually happened. Preserve draft text when retrying. Never show a success state in place of a failed action.

## Research data: the core feature

- Every stored round is a person-versus-AI result: the human pick and the AI pick of the same round. Never drop either, and never keep the round only in the browser.
- The neurodivergence answer goes to the server with consent. When the browser already holds the consent, the pick sends the full round with the answer. When the person answers for the first time, the app sends a one-time update of that stored round. Remembering the answer in the browser exists to send it with later rounds, never to keep it from the server. Copy and terms must say exactly this.

## Review and handoff

- Verify at 320 and 390 CSS px and at a desktop width: no overflow, no clipped labels, clear primary action, and a stable results grid. Check PL and EN, keyboard order, visible focus, accessible names and alt text. Aim for 44 x 44 CSS px for touch controls; check WCAG AA contrast where applicable. Do not rely on color alone.
- Check normal and reduced-motion flows. If testing is possible, exercise input, results, no match, copy and its fallback from the real UI. Mark prototypes and simulated states clearly, and say which checks were not run.
- Deliver one recommended direction and list only meaningful changes. When reviewing, show the problem, the evidence, and the smallest fix. Preserve approved behavior and keep unrelated app changes outside the diff.
