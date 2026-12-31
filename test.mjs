// node build.mjs test && node --test test.mjs. The numbers are the APP's own for the same file (OpenTV 2.8.1, iPhone, 29 Dec 2026, Baghdad time).
process.env.TZ = 'Asia/Baghdad';
import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
const { readExport, yearOf, recap, wantedYear, Unreadable } = await import('./.test/lib.mjs');
import { strToU8, zipSync } from 'fflate';
const now = new Date('2026-12-29T15:00:00+03:00'), enc = (s) => new TextEncoder().encode(s);
const { source, rows } = readExport('trakt-export.zip', readFileSync('sample/trakt-export.zip'));
const y = yearOf(rows, now);
test('the same year as the app: 206 days, 21 in a row, 5 in a day', () => {
  const r = recap(y, new Map(), now);
  assert.equal(source, 'trakt'); assert.equal(r.year, 2026);
  assert.deepEqual([r.activeDays, r.longestRun, r.runDays.length], [206, 21, 21]);
  assert.equal(Math.max(...r.perDay.values()), 5); assert.equal(r.type, 'nightOwl'); assert.equal(y.newShows, 15);
  assert.deepEqual(r.topFilms.map((f) => f.name), ['Interstellar', 'One Battle After Another', 'Perfect Days', 'Past Lives', 'Dune: Part Two']);
});
test('hours come from the lengths, and an unknown one is the average', () => {
  const meta = new Map(y.shows.slice(0, 1).map((s) => [s.key, { poster: null, runtime: 60, genres: ['Drama'] }]));
  const r = recap(y, meta, now);
  assert.equal(r.minutes, r.episodes * 60 + r.films * 110); assert.deepEqual(r.genre, { name: 'Drama', share: 100 });
});
test('Letterboxd: the diary’s day, never a day earlier in America', () => {
  const l = readExport('diary.csv', enc('Date,Name,Year,Letterboxd URI,Rating,Rewatch,Tags,Watched Date\n2026-01-02,Heat,1995,https://boxd.it/x,5,,,2026-01-01\n2026-02-02,Ran,1985,https://boxd.it/y,4,Yes,,2026-02-01\n'));
  const r = recap(yearOf(l.rows, now), new Map(), now);
  assert.equal(l.source, 'letterboxd'); assert.deepEqual([...r.perDay.keys()].sort(), ['2026-01-01', '2026-02-01']); assert.equal(r.films, 2); assert.equal(r.episodes, 0);
});
test('Simkl’s backup', () => {
  const s = readExport('SimklBackup.json', enc(JSON.stringify({ shows: [{ status: 'watching', show: { title: 'Silo', ids: { tvdb: 403245 } }, seasons: [{ number: 1, episodes: [{ number: 1, watched_at: '2026-05-01T20:00:00Z' }, { number: 2, watched_at: '2026-05-02T20:00:00Z' }] }] }], movies: [] })));
  assert.equal(s.source, 'simkl'); assert.equal(recap(yearOf(s.rows, now), new Map(), now).episodes, 2);
});
test('files it cannot use say why', () => {
  const why = (n, b) => { try { readExport(n, enc(b)); } catch (e) { assert.ok(e instanceof Unreadable); return e.message; } };
  assert.equal(why('a.txt', 'hello'), 'unknown'); assert.equal(why('a.json', '{}'), 'unknown'); assert.equal(why('a.zip', 'PK\u0003\u0004 not a zip'), 'broken');
});
test('January still means last year; an old file gets its latest year', () => {
  assert.equal(wantedYear(new Date(2027, 0, 5)), 2026); assert.equal(wantedYear(new Date(2027, 1, 5)), 2027);
  assert.equal(yearOf(rows, new Date(2029, 5, 1)).year, 2026);
});
test('an episode counts at its own season’s length', () => {
  const s = readExport('b.json', enc(JSON.stringify({ shows: [{ show: { title: 'X', ids: { tvdb: 1 } }, seasons: [1, 2].map((n) => ({ number: n, episodes: Array.from({ length: n }, (_, i) => ({ number: i + 1, watched_at: `2026-05-0${n}T2${i}:00:00Z` })) })) }], movies: [] })));
  const r = recap(yearOf(s.rows, now), new Map([['s1', { poster: null, runtime: 40, seasons: { 1: 30, 2: 50 }, genres: [] }]]), now);
  assert.equal(r.minutes, 130); assert.equal(r.topShows[0].minutes, 130);
});
test('the lookup keeps nothing: the title is only in the body, and answers and failures leave no trace', async () => {
  const { onRequestPost, onRequestGet } = await import('./functions/api/wrapped.js');
  const lines = [], real = { log: console.log, error: console.error, fetch: globalThis.fetch }, ask = (b) => onRequestPost({ request: { text: async () => b }, env: { TMDB_TOKEN: 'x' } });
  console.log = console.error = (...a) => lines.push(a);
  try {
    globalThis.fetch = async (u) => Response.json(u.includes('/search/') ? { results: [{ id: 1, title: 'Heat' }] } : { poster_path: '/h.jpg', runtime: 170, genres: [{ name: 'Crime' }] });
    const r = await ask('{"film":"Heat","year":"1995"}');
    assert.deepEqual(await r.json(), { poster: '/h.jpg', runtime: 170, genres: ['Crime'] }); assert.equal(r.headers.get('cache-control'), 'no-store');
    globalThis.fetch = async () => { throw new Error('Heat'); };
    assert.equal((await ask('{"film":"Heat"}')).status, 503);
    for (const bad of ['', '{', 'null', '{}', '{"tv":"1/../2"}', '{"film":["x"]}', '{"film":"x","year":"19"}']) assert.equal((await ask(bad)).status, 400, bad);
  } finally { Object.assign(console, { log: real.log, error: real.error }); globalThis.fetch = real.fetch; }
  assert.deepEqual(lines, []); assert.equal(onRequestGet, undefined);
});
test('films only: no show in the year, and the file’s other years are named', () => {
  const l = readExport('diary.csv', enc('Date,Name,Year,Letterboxd URI,Rating,Rewatch,Tags,Watched Date\n2026-01-02,Heat,1995,https://boxd.it/x,5,,,2026-01-01\n2024-02-02,Ran,1985,https://boxd.it/y,4,,,2024-02-01\n2022-02-02,Ikiru,1952,https://boxd.it/z,4,,,2022-02-01\n'));
  const y = yearOf(l.rows, now), r = recap(y, new Map(), now);
  assert.deepEqual(y.others, [2022, 2024]); assert.deepEqual(r.topShows, []); assert.equal(r.episodes, 0); assert.deepEqual(r.topFilms.map((f) => f.name), ['Heat']);
});
const zip = (files) => zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, typeof v === 'string' ? strToU8(v) : v])));
test('TV Time: both files once, UTC on your own clock, a dropped show stays out, and a ZIP in a ZIP', () => {
  const files = {
    'me/tracking-prod-records-v2.csv': 's_id,series_name,season_number,episode_number,created_at\n5,Dark,1,1,2026-01-01 22:30:00\n5,Dark,1,2,2025-12-31 20:00:00\n5,Dark,,,2026-01-01 00:00:00\n',
    'me/tracking-prod-records.csv': 'type,entity_type,movie_name,movie_year,created_at,series_id,season_number,episode_number\nwatch,episode,,,2026-02-01 10:00:00,5,1,1\nwatch,episode,,,2026-02-02 10:00:00,5,1,3\nwatch,episode,,,2026-02-03 10:00:00,9,1,1\nwatch,movie,Heat,1995,2026-03-01 18:00:00,,,\ntowatch,movie,Ran,1985,2026-03-02 18:00:00,,,\n',
    'me/user_tv_show_data.csv': 'tv_show_id,tv_show_name\n5,Dark\n', 'me/access_token.csv': 'token\nx\n',
  };
  for (const bytes of [zip(files), zip({ 'inner.zip': zip(files) })]) {
    const l = readExport('x.zip', bytes), r = recap(yearOf(l.rows, now), new Map(), now);
    assert.equal(l.source, 'tvtime'); assert.equal(r.films, 1);
    assert.deepEqual([...r.perDay.keys()].sort(), ['2026-01-02', '2026-02-02', '2026-03-01']); // 22:30 UTC is the 2nd in Baghdad
  }
});
test('IMDb: rated films on the day they were rated, the watchlist and shows left out', () => {
  const l = readExport('ratings.csv', enc('Const,Your Rating,Date Rated,Title,Title Type,Year\ntt1,8,2026-04-02,Heat,Movie,1995\ntt2,9,2026-04-03,Dark,TV Series,2017\ntt3,,,Ran,Movie,1985\n'));
  const y = yearOf(l.rows, now); assert.equal(l.source, 'imdb'); assert.deepEqual(y.films.map((f) => [f.name, f.stars]), [['Heat', 8]]); assert.deepEqual(y.shows, []);
});
test('Bingers: watches.csv on its own, and a show with only a TMDB id', () => {
  const l = readExport('watches.csv', enc('\uFEFFtype,title,tvdb_id,tmdb_id,season_number,episode_number,first_watched_at,last_watched_at,plays\nepisode,Dark,,70523,1,1,2026-01-05T20:00:00Z,2026-01-09T20:00:00Z,2\nmovie,Heat,,949,,,2026-02-05T20:00:00Z,2026-02-05T20:00:00Z,1\n'));
  const y = yearOf(l.rows, now); assert.equal(l.source, 'bingers'); assert.deepEqual(y.shows.map((s) => [s.id, s.name, s.count]), [['1000070523', 'Dark', 2]]); assert.equal(y.films[0].name, 'Heat');
});
test('Serializd, from the Serializd Data Extractor: watches and rewatches, nothing else', () => {
  const l = readExport('serializd-export.csv', enc('type,media_type,tmdb_id,imdb_id,tvdb_id,title,year,season,episode,watched_at,rating,review,status\nwatch,episode,95396,,,Severance,2022,1,1,2026-01-05T20:00:00Z,,,\nrewatch,episode,95396,,,Severance,2022,1,1,2026-03-05T20:00:00Z,,,\nrating,season,95396,,,Severance,2022,1,,2026-01-06T20:00:00Z,9,,\nwatchlist,show,1396,,,Breaking Bad,2008,,,2026-01-06T20:00:00Z,,,\nreview,episode,95396,,,Severance,2022,1,1,2026-01-06T20:00:00Z,,"Good, very",\n'));
  const y = yearOf(l.rows, now); assert.equal(l.source, 'serializd'); assert.deepEqual(y.shows.map((s) => [s.id, s.name, s.count]), [['1000095396', 'Severance', 2]]); assert.deepEqual(y.films, []);
});
test('Sofa Time: watched, not wanted', () => {
  const l = readExport('sofa.zip', zip({
    'watchedShow_(2026).json': JSON.stringify([{ title: 'Dark', tmdb: 70523, type: 'tv', addedDate: '2026-01-05T00:00:00Z', seasons: [{ number: 1, episodes: [{ number: 1, addedDate: '2026-01-01T20:00:00Z' }] }] }]),
    'watchedMovie_(2026).json': JSON.stringify([{ title: 'Heat', tmdb: 949, type: 'movie', release_date: '1995-12-15T00:00:00Z', addedDate: '2026-04-01T00:00:00Z', rating: 9 }]),
    'watchlistMovie_(2026).json': JSON.stringify([{ title: 'Ran', tmdb: 11645, type: 'movie', addedDate: '2026-05-01T00:00:00Z' }]),
  }));
  const y = yearOf(l.rows, now); assert.equal(l.source, 'sofatime'); assert.equal(y.shows[0].name, 'Dark'); assert.deepEqual(y.films.map((f) => f.name), ['Heat']);
});
test('the count: once a browser, only on our own site, nothing in the request', async () => {
  const { countOnce } = await import('./.test/lib.mjs');
  const sent = [], kept = new Map(), store = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v) }, send = async (...a) => { sent.push(a); return { ok: true }; };
  await countOnce('localhost', store, send); assert.equal(sent.length, 0);
  await countOnce('wrapped.theopentv.com', store, async () => ({ ok: false })); assert.equal(kept.size, 0); // not counted, so not remembered
  await countOnce('wrapped.theopentv.com', store, send); await countOnce('wrapped.theopentv.com', store, send);
  assert.deepEqual(sent, [['/api/count', { method: 'POST' }]]); assert.deepEqual([...kept], [['counted', '1']]);
  await countOnce('wrapped.theopentv.com', { getItem() { throw new Error('blocked'); } }, send); assert.equal(sent.length, 1);
});
test('the count on the server: a day and a number, and nothing else reaches the database', async () => {
  const { default: worker } = await import('./worker.mjs');
  const asked = [], env = { COUNT: { prepare: (sql) => ({ bind: (...v) => ({ run: async () => { asked.push([sql, v]); } }) }) } };
  const ask = (method) => worker.fetch(new Request('https://wrapped.theopentv.com/api/count', { method, headers: { 'user-agent': 'Someone', 'cf-connecting-ip': '1.2.3.4' }, body: method === 'POST' ? 'Heat' : undefined }), env);
  assert.equal((await ask('GET')).status, 405); assert.equal(asked.length, 0);
  const r = await ask('POST'); assert.equal(r.status, 204); assert.equal(asked.length, 1);
  assert.deepEqual(asked[0][1], [new Date().toISOString().slice(0, 10)]); assert.equal(r.headers.get('set-cookie'), null);
});
test('every language has every word, and the sitemap has its page', async () => {
  const { LANGS, words, pageOf, fill } = await import('./pages.mjs');
  const keys = (o, p = '') => Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' && !Array.isArray(v) && !['one', 'other'].some((f) => f in v) ? keys(v, `${p}${k}.`) : [p + k])).sort();
  const page = readFileSync('page.html', 'utf8'), map = readFileSync('public/sitemap.xml', 'utf8'), en = keys(words('en'));
  for (const l of LANGS) {
    assert.deepEqual(keys(words(l)), en, l); assert.ok(map.includes(`theopentv.com${pageOf(l)}</loc>`), l);
    assert.doesNotMatch(fill(page, l, { v: '1', css: '' }), /\{\{|undefined/, l);
  }
});
