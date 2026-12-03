# Meme Protocol

**Say it with a meme.** Type a message or reply, copy one of four memes, and see which one AI picked.
Built by [Fundacja Serio](https://serio.org.pl) for cognitive accessibility. The deployment target is `meme.serio.org.pl`.

## Run locally

```sh
npm install
npx wrangler dev
```

`npm install` builds the app and seeds local D1 and R2 with 24 synthetic fixtures. A session without
credentials uses random picks. To try real selection, copy `.dev.vars.example` to `.dev.vars` and add an Anthropic key.
After code changes run `npm run dev`. A development config can bind Workers AI as `DEV_AI`. See [repository checks](CONTRIBUTING.md) for verification.
Use `/intent` to express a message, `/reply` to answer one, and `/terms` for terms and rights.
English is the default. The app uses Polish when it is your preferred supported browser language.

## How it works

- `POST /api/rounds` sends the text and the full catalogue to Claude Haiku using prompt caching.
  Both modes choose four distinct memes. Blocked, timed-out or invalid responses fall back to random picks.
- `POST /api/choices` saves the first answer and reveals the AI pick. Identical retries replay the choice.
- `GET /media/{asset_id}.{ext}` serves the original image from R2.
- A round stores mode, IDs, order, picks and the optional neurodivergence answer. Message text stays out of storage.

## Catalogue

`catalogue/catalogue.json` holds 571 uncaptioned Imgflip templates. Each record has `asset_id`,
`keywords`, `meaning`, `alt`, `source_url`, and `mime`. Catalogue text is in English.
`node scripts/discover.mjs` stages candidate images in `catalogue/images/` and writes candidate IDs,
source URLs and MIME types in `.wrangler/catalogue/`. Add the English text fields before import.
Stage the existing seed from an approved offline image set in `catalogue/images/` as `<asset_id>.png` or `<asset_id>.jpg`. Verify rights before remote import.

```sh
node scripts/import.mjs catalogue/catalogue.json --local
node scripts/import.mjs catalogue/catalogue.json --remote [--preview]
```

Import reconciles storage to the seed. Run one import at a time per bucket.

## Eval

`node scripts/eval.ts` checks production prompt construction and scores 48 English prompts locally.
Results and a review sheet go in `.wrangler/eval-results/`. With Wrangler authenticated to the project's
Workers Free account, add `--workers-ai-free` for three calls with synthetic prompts and fixture metadata.

## Licence

Code is MIT licensed. See `/terms` for image rights.
