# Meme Protocol

**Say it with a meme.** Type what you want to say, or the message you are answering. Pick one of four
memes, it lands in your clipboard, then see which one the AI picked. Built by
[Fundacja Serio](https://serio.org.pl) for cognitive accessibility: one linear flow, no account.
Hosted at [meme.serio.org.pl](https://meme.serio.org.pl).

## Run locally

```sh
npm install
npx wrangler dev
```

`npm install` builds the app and seeds the local D1 database and R2 bucket with 24 synthetic
fixtures (`fixtures/`). No credentials are needed: without `ANTHROPIC_API_KEY` every round shows
four random memes. To try real selection, copy `.dev.vars.example` to `.dev.vars` and add a key.
After code changes run `npm run dev` (build, then serve). `npm run check` runs types, tests and build.

## How it works

- `POST /api/rounds` sends the whole eligible catalogue for the mode and the text to Claude Haiku
  in one call. It returns four ids from four families, or `BLOCKED` for harmful input. Blocked,
  timed-out or invalid answers fall back to four random memes, so a person always gets memes.
- `POST /api/choices` stores the first answer atomically (replay on identical retry, 409 on
  conflict, 410 when the 30-minute round expired) and reveals the AI pick.
- `GET /media/{asset_id}.{ext}` serves the original image from R2.
- The text is never stored; a round keeps mode, ids, order, both picks and the optional
  neurodivergence answer.

## Catalogue

`catalogue/catalogue.json` holds the production seed: popular templates found through the
[Imgflip API](https://imgflip.com/api), with English metadata and Polish in `translations.pl`.
Images are not in this repository; the import script downloads them from `origin_url`.

```sh
node scripts/import.mjs catalogue/catalogue.json --local
node scripts/import.mjs catalogue/catalogue.json --remote [--preview]
```

The import is idempotent and syncs: records and images missing from the file are deleted, so
removing a record and importing again takes a meme down. Run `--remote` after the first deploy, which creates `meme-db` and
`meme-images` (`meme-db-preview` and `meme-images-preview` for preview versions).

## Licence

Code: MIT. Images belong to their authors; see `/regulamin`.
