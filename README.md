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
Pages are static. Polish lives at `/`, English under `/en/`; the PL / EN switch in the header changes language.

To install the web app, use Chrome's install menu. The extension adds Reply with a meme to the menu for selected text and shows one image meme picked for it. Deploy the web app first, then open `chrome://extensions`, enable Developer mode, choose **Load unpacked**, and select `extension/`.

To package the committed extension from the repository root, run `git -C extension archive --format=zip -o ../meme-protocol-chrome.zip HEAD`.

## How it works

- `POST /api/rounds` takes a message, an optional `emotion` from the pad (`joy`, `sadness`, `surprise`,
  `calm`, 0–100) or both, and makes one Claude Haiku call with the cached catalogue and no database access.
  Haiku names four memes, its best first. Blocked, timed-out or invalid answers fall back to four random
  memes, drawn from the nearest to the emotion when one is given. The round travels in an encrypted token.
- `POST /api/choices` stores the round (human and AI pick, plus a remembered answer) and returns the AI pick and the statistics.
- `POST /api/answers` adds the first neurodivergence answer to a stored round once.
- The browser loads each meme straight from Imgflip. We keep no copies.
- A stored round holds mode, IDs, order, and picks. Message text stays out of storage.
  Spending is capped in the Anthropic console, not in the app.

Workers Builds runs `npm run deploy` on `main` and `npm run deploy:preview` on other branches; both apply D1 migrations first. `npm run dev` uses the preview database and the key in `.dev.vars`.

## Catalogue

`catalogue/images.json` holds 570 uncaptioned Imgflip templates and `catalogue/gifs.json` the GIPHY GIFs. Each record has `asset_id`, `url`,
`keywords`, `meaning`, `alt`, `emotion` and `mime`. Catalogue text is in English. `asset_id` is the only ID
and the one the prompt uses. `url` is the one link to the file, also shown as its source; its origin must be in
`MEDIA_ORIGINS` in `src/lib/config.ts`, which lists only hosts that send CORS, or Copy fails. `mime` is
`image/png`, `image/jpeg` or `image/gif`. `emotion` is one of `joy`, `sadness`, `surprise` or `calm`, a hint for
Haiku and the fallback; the app never shows it. The Worker bundles the file, so a catalogue change ships with a deploy.

The eval in `eval/` runs every case in `eval/cases.json` (image and GIF picks, captions, injections, harm) on production Haiku. `npm run eval -- prompt` writes each exact production prompt to `.wrangler/eval/prompts/`; one Haiku call answers one prompt, and `npm run eval -- check <id> '<json>'` validates the answer like the app does. `sheet` writes a blind sheet (input and shuffled image descriptions, no model or pick) for an independent judge, whose verdicts go in `.wrangler/eval/grades.json`; `report` builds `.wrangler/eval/report.html` with the input, the chosen images, the judge verdict and the notes in `.wrangler/eval/notes.json`.

## Licence

Code is MIT licensed. See `/terms` for image rights.
