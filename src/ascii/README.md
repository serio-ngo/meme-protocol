# ASCII core

`raster(rgba, width, height, preset, previous?)` turns RGBA pixels into a Frame `{ cols, rows, cells, colors?, keys, range }`; `paint(frame, preset, scale)` draws it back to RGBA pixels. No dependencies and no DOM, so it runs in browsers, workers, Node and Cloudflare Workers.

Glyphs come from Terminus Font 4.49.1 (`ter-u16b`) under the SIL Open Font License 1.1 in `OFL.txt`; `npm run ascii:atlas` regenerates `atlas.ts`, and `npm run ascii:samples` renders catalogue samples after `npm run build`.
