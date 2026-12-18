# <img src="public/og-card.png" alt="meme_protocol" width="480">

[**Say it with a meme.**](https://meme.serio.org.pl) Type what you mean. Pick one of four memes and see which one AI picked. Built by [Fundacja Serio](https://serio.org.pl).

## Run locally

```sh
npm ci
npm run dev -- --local
```

Without a key, every set shows its fixed preset. For AI selection, copy `.dev.vars.example` to `.dev.vars` and add an Anthropic API key.

- **Chrome extension:** paused (11 December 2026); [`extension/`](extension/) stays as it is, without tests, and still sends mode "reply": it must switch to mode "intent" before it is turned back on.
- **Checks:** `npm run check`; browser tests: `npx playwright install chromium` once, then `npm run e2e`.
- **Activity analysis:** `npx wrangler d1 execute MEME_DB --command "$(tr '\n' ' ' < analysis/activity.sql)" --remote` prints the four result sets of [`analysis/activity.sql`](analysis/activity.sql).
- **Haiku eval:** `npm run eval` scores [`eval/cases.json`](eval/cases.json) with promptfoo using the key in `.dev.vars`; unlike the offline contract tests in CI, this manually checks meaning and caption style after prompt, model or catalogue changes. Unchanged cases come from the cache in `.wrangler/promptfoo`. `npm run redteam` probes the pick prompt for injection and hijacking. Both run only locally.

The [catalogue](catalogue/) stays in Git. Code is [MIT](LICENSE); [terms and image rights](https://meme.serio.org.pl/terms).
