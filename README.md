# OpenTV Wrapped

**[wrapped.theopentv.com](https://wrapped.theopentv.com)**

Your year in TV and film, as cards you can share. Drop in the export from **Trakt**, **Letterboxd**, **Serializd**, **Simkl**, **TV Time**, **IMDb**, **Bingers** or **Sofa Time**. It's free: no VIP, no Pro, no account.

In English, Arabic, French, Italian, Spanish, Portuguese (Brazil), German, Turkish and Polish. Each language is one file in [`words/`](words); corrections are welcome.

![The page](public/img/wrapped-share.png)

## Run it yourself

```bash
git clone https://github.com/theopentv/opentv-wrapped
cd opentv-wrapped
docker build -t opentv-wrapped .
docker run -p 8080:8080 -e TMDB_TOKEN=your_token opentv-wrapped
```

Then open http://localhost:8080. Without Docker (Node 20 or newer): `npm ci && npm run build && TMDB_TOKEN=your_token npm start`.

`TMDB_TOKEN` is the "API Read Access Token" from [your TMDB settings](https://www.themoviedb.org/settings/api), free for personal use. Without it the cards still work, with coloured blocks instead of posters and estimated hours.

The Share button needs HTTPS or localhost, because browsers only allow sharing there. Saving works everywhere.

## What it keeps

Nothing about you or what you watched. Our copy keeps one number a day: how many Wrappeds were made.

- **Your file** is opened by the page in your browser. It is never sent anywhere.
- **The titles** in the year it shows (up to 80 shows and 120 films) are sent to the server, one request each, to find posters, lengths and genres. The server asks TMDB and forgets. The titles are in no database, no cache and no log line, and the title travels in the request body, so it doesn't end up in an access log either.
- **The posters** load from TMDB's image server straight into your browser, so TMDB sees those requests.
- **The count:** when your cards appear, the page on wrapped.theopentv.com sends one empty request, and the server adds 1 to that day's number. Nothing else is stored with it: no address, no country, no source app, no titles. Your browser keeps the word `counted` in its local storage so it isn't counted twice; clear it whenever you like. The example isn't counted, and a copy you run yourself never sends this. It's in [`src/count.ts`](src/count.ts), [`worker.mjs`](worker.mjs) and [`count.sql`](count.sql).
- No cookies, no analytics. The page's own security policy only lets it talk to its own server and to TMDB's images.

Our copy at wrapped.theopentv.com runs on Cloudflare with its logs and its analytics switched off. Like any host, Cloudflare still handles the connection itself. If you'd rather not have that either, run your own.

The whole server is [`server.mjs`](server.mjs) and [`functions/api/wrapped.js`](functions/api/wrapped.js), about 80 lines together. Ours adds [`worker.mjs`](worker.mjs) for the count.

## Which file

| App | Where | What to drop in |
| --- | --- | --- |
| Trakt | Settings > Data > Export | the ZIP |
| Letterboxd | Settings > Import & Export > Export your data | the ZIP, or `diary.csv` |
| Simkl | simkl.com/apps/backup | the ZIP with the JSON file (the CSV only has your last episode of each show) |
| Serializd | it has no export; the [Serializd Data Extractor](https://chromewebstore.google.com/detail/serializd-data-extractor/kgpimfpfcielkmomoicegfcbaacooein) extension (by Bingeboxd, not us) makes one | `serializd-export.csv` |
| TV Time | the ZIP it emailed you before it shut down | the ZIP |
| IMDb | Your ratings > ⋯ > Export | the CSV. Films only, on the day you rated them, the one date IMDb keeps |
| Bingers | export your data in the app | the ZIP, or `watches.csv` |
| Sofa Time | export your data in the app | the ZIP |

## Good to know

- A file with only films gives film cards, and one with only shows gives show cards.
- Exports don't say how long you watched. An episode counts at its season's average length and a film at its own, so the hours are close, not exact.
- You get the current year. In January you still get the year that just ended. If your file has nothing from it, you get the latest year it has.
- Every month and every older year are in the [OpenTV app](https://theopentv.com), free too. It reads the same file.

## Working on it

`npm ci`, `npm run build`, `npm test`. The parsers in `src/app` come from [the OpenTV app](https://github.com/theopentv/opentv-app), so a fix belongs there too. `worker.mjs` and `wrangler.toml` are how wrapped.theopentv.com runs on Cloudflare; you don't need them. The example export in `sample/` is made up.

MPL-2.0. Not affiliated with any of the apps named here. This product uses the TMDB API but is not endorsed or certified by TMDB.
