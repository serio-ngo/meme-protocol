# Meme Protocol

**Say it with a meme.** Type a message or reply, copy one of four memes, and see which one AI picked.
Built by [Fundacja Serio](https://serio.org.pl) for cognitive accessibility. The deployment target is `meme.serio.org.pl`.

## Run locally

```sh
npm install
npx wrangler dev
```

`npm install` builds the app. A session without credentials uses random picks. To try real selection, copy `.dev.vars.example` to `.dev.vars` and add an Anthropic key.
After code changes run `npm run dev`. Run `npm run check` for the local gates and API tests.
Use `/intent` to express a message, `/reply` to answer one, and `/terms` for terms and rights.
Pages are static. English lives at `/`, Polish under `/pl/`; an English page moves a Polish browser there.

## How it works

- `POST /api/rounds` makes one Claude Haiku call with the cached catalogue and no database access.
  Haiku names its best meme first, then the best of each other hidden category. Blocked, timed-out
  or invalid answers fall back to one random meme per category. The round travels in an encrypted token.
- `POST /api/choices` reveals the AI pick and returns the statistics: one database read.
- `POST /api/answers` stores the round once, with the optional neurodivergence answer: one database write.
- The browser loads each meme straight from Imgflip. We keep no copies.
- A stored round holds mode, IDs, order, picks and the optional answer. Message text stays out of storage.
  Spending is capped in the Anthropic console, not in the app.

Workers Builds runs `npm run deploy` on `main` and `npm run deploy:preview` on other branches; both apply D1 migrations first. `npm run dev` uses the preview database and the key in `.dev.vars`.

## Catalogue

`catalogue/catalogue.json` holds 571 uncaptioned Imgflip templates. Each record has `asset_id`, `category`,
`keywords`, `meaning`, `alt`, `source_url`, `image_url`, and `mime`. Catalogue text is in English.
`category` is `happy`, `sad`, `angry` or `neutral`: the feeling the sender expresses. The app never shows it.
The Worker bundles the file, so a catalogue change ships with a deploy. Each tile links to its Imgflip page.
`node scripts/discover.mjs` stages candidate images in `catalogue/images/` and writes candidate IDs,
source URLs and MIME types in `.wrangler/catalogue/`. Add the English text fields and `image_url` before adding records.

## Eval

`node scripts/eval.ts` checks production prompt construction and scores 48 English prompts locally.
Results and a review sheet go in `.wrangler/eval-results/`. With Wrangler authenticated to the project's
Workers Free account, add `--workers-ai-free` for three calls with synthetic prompts and fixture metadata.

## Licence

Code is MIT licensed. See `/terms` for image rights.
