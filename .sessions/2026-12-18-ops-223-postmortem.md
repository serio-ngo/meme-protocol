Status: open. Page loader and ASCII hero on /intent are not delivered; fixes are written locally but not verified.

<!-- notes -->

# Postmortem: ops#223, pull request #60 (18 December 2026, Europe/Warsaw)

## Impact

- Owner, 18 December 2026: the page loader must be the ASCII tile loader, 1:1, and the hero must be ASCII. Neither reached the screen; the owner had to repeat the loader request more than once.

## Causes

1. Page loader shown only when the page was not ready after 200 ms. Nobody asked for that threshold; on a normal load the loader never appears. Later fixes changed its look and code reuse but kept the threshold, so it still never showed.
2. `ASCII_ART.selector` skipped the hero on pages with a mode description, a rule that existed only for the intent/reply split. Reply was removed, the rule was not, so /intent (where /reply redirects) kept a plain-text hero.
3. Verification proved the wrong cases: the loader test covered only a throttled first visit; browser checks ran on a fast local server where the loader never shows; the hero was checked on / only, never on /intent.
4. Work was handed to coder agents and accepted from their reports, not from the result on screen against the owner's words. The mood pad lost its heat fill and hover outline the same way until a before/after comparison was forced.
5. Corrections fixed symptoms (look, timing, reuse) instead of the root cause (the loader never showing).

## Removal of the causes

- Each requirement is checked against the owner's exact wording, on the page and URL the owner uses, with a screenshot, before any status is reported.
- No thresholds, conditions or behaviour the owner did not ask for.
- Removing a feature includes removing every rule that existed only for it (grep its names and selectors).
- No completion claims; only evidence: screenshots and command output.

## Next

- Hero: `ASCII_ART.selector` becomes `.hero, .landing h2, .vs, .logo`.
- Page loader: the tile loader starts on every page load over the main area below the header and dissolves to the page.
- Verify both on / and /intent in the browser, run gates and e2e, then push to pull request #60.

<!-- /notes -->
