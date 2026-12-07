# ![meme_protocol](public/og-card.png)

[**Say it with a meme.**](https://meme.serio.org.pl) Type what you mean or paste a message you want to reply to. Pick one of four memes and see which one AI picked. Built by [Fundacja Serio](https://serio.org.pl).

## Run locally

```sh
npm ci
npm run dev -- --local
```

Without a key, picks are random. For AI selection, copy `.dev.vars.example` to `.dev.vars` and add an Anthropic API key.

- **Chrome extension:** load [`extension/`](extension/) as an unpacked extension in `chrome://extensions`.
- **Checks:** `npm run check`; browser tests: `npm run e2e`.
- **Activity analysis:** `npx wrangler d1 execute MEME_DB --command "$(tr '
' ' ' < analysis/activity.sql)" --remote` prints the four result sets of [`analysis/activity.sql`](analysis/activity.sql).
- **Haiku eval:** `node --env-file=.dev.vars eval/run.mjs live`. For a clean run, set `MEME_EVAL_DIR` to a new directory. No requests to the deployed app or D1.

The [catalogue](catalogue/) stays in Git. Code is [MIT](LICENSE); [terms and image rights](https://meme.serio.org.pl/terms).
