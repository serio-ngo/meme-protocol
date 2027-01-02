# <img src="public/og-card.png" alt="znak" width="480">

[**Say it with a meme.**](https://znak.serio.org.pl) Type what you mean. Pick one of four memes and see which one AI picked. Built by [Fundacja Serio](https://serio.org.pl).

## Run locally

```sh
npm ci
npm run dev -- --local
```

There is no local key file: the Anthropic key lives only in Cloudflare (the Worker's secret and the Previews secret). Locally every set shows its fixed preset. `PROFILE_KEY`, a second secret of the Worker, seals the profiles of signed-in people: changing it makes them unreadable. Locally it is random. Every pushed branch gets a Worker Preview at `https://<branch>-meme-protocol.adrian-801.workers.dev` with AI selection; paid calls run only there and in production.

- **Chrome extension:** paused (11 December 2026); [`extension/`](extension/) stays as it is, without tests.
- **Checks:** `npm run check`; browser tests: `npx playwright install chromium` once, then `npm run e2e`.
- **Activity analysis:** `npx wrangler d1 execute MEME_DB --command "$(tr '\n' ' ' < analysis/activity.sql)" --remote` prints the four result sets of [`analysis/activity.sql`](analysis/activity.sql).
- **Eval:** `npm run eval` sends every case of [`eval/cases.json`](eval/cases.json), in ASCII, image and GIF mode, through `/api/model` of the current branch's Preview (push first; `PREVIEW_URL=<origin>` picks another), which answers only on `*.workers.dev`. A Sonnet grader marks the choice and the captions; every text a model reads is in [`src/lib/prompt.ts`](src/lib/prompt.ts). Unchanged cases come from the cache in `.wrangler/promptfoo`.

The [catalogue](catalogue/) stays in Git. Code is [MIT](LICENSE); [terms](https://znak.serio.org.pl/terms).
