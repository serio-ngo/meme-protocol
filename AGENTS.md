# Agent instructions

Read @.brand/AGENTS.md before work (a copy of serio-ngo/brand's shared rules; this public repository has no brand package dependency).
Product contract: `MEME-PROTOCOL.md` and issue #179 in serio-ngo/ops. Bugs and alerts are issues in serio-ngo/ops labelled `app:meme-protocol`.
Code, identifiers, catalogue fields and docs are English; Polish only in UI copy, `/regulamin` and `translations.pl` values.
Every value except secrets lives in `src/lib/config.ts`. Fixtures use invented text and the synthetic images from `scripts/fixtures.mjs`.
Keep translated interface copy short and reusable across screens and errors. Reuse an existing message first. Keep examples and terms as content and preserve accessible labels and required notices.
