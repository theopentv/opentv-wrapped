// node build.mjs test && node --test test.mjs. The numbers are the APP's own for the same file (OpenTV 2.8.1, iPhone, 29 Dec 2026, Baghdad time).
process.env.TZ = 'Asia/Baghdad';
import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
const { readExport, yearOf, recap, wantedYear, Unreadable } = await import('./.test/lib.mjs');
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
