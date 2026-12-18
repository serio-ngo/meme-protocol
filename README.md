# <img src="public/og-card.png" alt="meme_protocol" width="480">

[**Say it with a meme.**](https://meme.serio.org.pl) Type what you mean. Pick one of four memes and see which one AI picked. Built by [Fundacja Serio](https://serio.org.pl).

## Run locally

```sh
npm ci
npm run dev -- --local
```

There is no local key file: the Anthropic key lives only in Cloudflare (the Worker's secret and the Previews secret). Locally every set shows its fixed preset. Every pushed branch gets a Worker Preview at `https://<branch>-meme-protocol.adrian-801.workers.dev` with AI selection; paid calls run only there and in production.

- **Chrome extension:** paused (11 December 2026); [`extension/`](extension/) stays as it is, without tests.
- **Checks:** `npm run check`; browser tests: `npx playwright install chromium` once, then `npm run e2e`.
- **Activity analysis:** `npx wrangler d1 execute MEME_DB --command "$(tr '\n' ' ' < analysis/activity.sql)" --remote` prints the four result sets of [`analysis/activity.sql`](analysis/activity.sql).
- **Haiku eval:** `npm run eval` scores [`eval/cases.json`](eval/cases.json) with promptfoo; picks, captions and the Sonnet grader go through `/api/model` of the current branch's Preview (push first; `PREVIEW_URL=<origin>` picks another), which answers only on `*.workers.dev`. Unlike the offline contract tests in CI, it checks meaning and caption style after prompt, model or catalogue changes. Unchanged cases come from the cache in `.wrangler/promptfoo`.

The [catalogue](catalogue/) stays in Git. Code is [MIT](LICENSE); [terms and image rights](https://meme.serio.org.pl/terms).
