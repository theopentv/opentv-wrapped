/** The year, from the rows. Counted the way the app counts it (stats-calc.ts computeWrapped); test.mjs holds the two against each other. */
import type { ForeignRows } from './app/foreign-import';
import { bingeReport, watchingType, type WatchingType } from './app/pure';

export type Meta = { poster: string | null; runtime: number | null; seasons?: Record<string, number>; genres: string[]; name?: string };
export type Title = { key: string; id: string; name: string; year: string; count: number };
export type Play = { key: string; season: string; day: string; hour: number | null; film: boolean };
export type Year = { year: number; plays: Play[]; shows: Title[]; films: (Title & { stars: number | null; last: string })[]; newShows: number; others: number[] };

/** The day and hour on the reader's own clock; a date with a space in it is UTC, as TV Time and the app write it; a bare date (the app's parsers write noon for it) stays the day it says. */
function when(at: string): { day: string; hour: number | null } | null {
  const bare = /^(\d{4}-\d\d-\d\d)(?:[ T](?:00|12):00:00(?:\.0+)?Z?)?$/.exec(at);
  if (bare) return { day: bare[1]!, hour: null };
  const d = new Date(/^\S+ \d\d:\d\d(:\d\d(\.\d+)?)?$/.test(at) ? `${at.replace(' ', 'T')}Z` : at);
  if (Number.isNaN(+d) || d.getFullYear() < 1950) return null;
  const p = (n: number) => String(n).padStart(2, '0');
  return { day: `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`, hour: d.getHours() };
}

/** Until the end of January everybody means the year that just ended. */
export const wantedYear = (now: Date) => now.getFullYear() - (now.getMonth() === 0 ? 1 : 0);

export function yearOf(rows: ForeignRows, now: Date): Year | null {
  const names = new Map(rows.showRows.map((r) => [r.tv_show_id, r.tv_show_name]));
  const all: (Play & { name: string; id: string; y: string })[] = [];
  const seen = new Set<string>();
  const put = (key: string, dup: string, at: string, film: boolean, name: string, id: string, y: string, season = '') => {
    const w = when(at);
    if (!w || w.day > '2100' || seen.has(dup)) return;
    seen.add(dup); // the same viewing listed in two files is one viewing
    all.push({ key, season, ...w, film, name, id, y });
  };
  for (const r of rows.episodeRows) put(`s${r.s_id}`, `s${r.s_id}|${r.season_number}|${r.episode_number}|${r.created_at}`, r.created_at ?? '', false, r.series_name || names.get(r.s_id) || '', r.s_id!, '', String(r.season_number ?? ''));
  for (const r of rows.movieRows) if (r.type === 'watch' || r.type === 'rewatch') put(`f${r.movie_name}|${r.movie_year ?? ''}`, `f${r.movie_name}|${r.movie_year ?? ''}|${(r.created_at ?? '').slice(0, 10)}`, r.created_at ?? '', true, r.movie_name!, '', r.movie_year ?? '');
  if (!all.length) return null;

  const years = new Set(all.map((p) => +p.day.slice(0, 4)));
  const want = wantedYear(now);
  const year = years.has(want) ? want : Math.max(...[...years].filter((y) => y <= now.getFullYear()));
  if (!Number.isFinite(year)) return null;
  const plays = all.filter((p) => +p.day.slice(0, 4) === year);

  const first = new Map<string, string>();
  for (const p of all) if (!p.film && p.day < (first.get(p.key) ?? '9')) first.set(p.key, p.day);
  const count = (film: boolean) => {
    const m = new Map<string, Title & { last: string }>();
    for (const p of plays) if (p.film === film) {
      const t = m.get(p.key) ?? { key: p.key, id: p.id, name: p.name, year: p.y, count: 0, last: '' };
      t.count++; if (p.day > t.last) t.last = p.day;
      m.set(p.key, t);
    }
    return [...m.values()];
  };
  const ten = new Map(rows.movieRatings.map((r) => [r.name, r.ten]));
  const shows = count(false).sort((a, b) => b.count - a.count);
  const films = count(true).map((f) => ({ ...f, stars: ten.get(f.name) ?? null })).sort((a, b) => (b.stars ?? 0) - (a.stars ?? 0) || b.last.localeCompare(a.last));
  return { year, plays: plays.map(({ key, season, day, hour, film }) => ({ key, season, day, hour, film })), shows, films, newShows: shows.filter((s) => first.get(s.key)!.startsWith(String(year))).length, others: [...years].filter((x) => x !== year && x <= now.getFullYear()).sort((a, b) => a - b) };
}

export type Recap = {
  year: number; minutes: number; episodes: number; films: number; showCount: number;
  topShows: { name: string; minutes: number; poster: string | null }[];
  topFilms: { name: string; stars: number | null; poster: string | null }[];
  posters: string[];
  genre: { name: string; share: number } | null;
  activeDays: number; longestRun: number; runDays: string[]; perDay: Map<string, number>;
  type: WatchingType;
};

const mean = (v: number[], other: number) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : other);

export function recap(y: Year, meta: Map<string, Meta>, now: Date): Recap {
  const known = (film: boolean) => mean([...meta].filter(([k, m]) => (k[0] === 'f') === film && m.runtime).map(([, m]) => m.runtime!), film ? 110 : 42);
  const usual = { s: known(false), f: known(true) };
  const len = (p: Play) => { const m = meta.get(p.key); return m?.seasons?.[p.season] || m?.runtime || (p.film ? usual.f : usual.s); };
  const spent = new Map<string, number>();
  const pic = (key: string) => meta.get(key)?.poster ?? null;
  const perDay = new Map<string, number>(), genres = new Map<string, number>(), filmsOn = new Map<string, number>();
  let minutes = 0, tagged = 0;
  for (const p of y.plays) {
    const m = len(p);
    minutes += m;
    spent.set(p.key, (spent.get(p.key) ?? 0) + m);
    perDay.set(p.day, (perDay.get(p.day) ?? 0) + 1);
    if (p.film) filmsOn.set(p.day, (filmsOn.get(p.day) ?? 0) + 1);
    const g = meta.get(p.key)?.genres[0];
    if (g) { tagged += m; genres.set(g, (genres.get(g) ?? 0) + m); }
  }
  const topShows = y.shows.map((s) => ({ name: s.name || meta.get(s.key)?.name || '', minutes: spent.get(s.key) ?? 0, poster: pic(s.key), episodes: s.count })).sort((a, b) => b.minutes - a.minutes);
  const b = bingeReport([...perDay].flatMap(([d, n]) => Array<string>(n).fill(d)));
  const g = [...genres].sort((a, c) => c[1] - a[1])[0];
  const timed = y.plays.filter((p) => p.hour != null);
  const films = y.plays.filter((p) => p.film).length, episodes = y.plays.length - films;
  const total = Math.round((Math.min(+new Date(y.year, 11, 31), +now) - +new Date(y.year, 0, 1)) / 864e5) + 1;
  return {
    year: y.year, minutes: Math.round(minutes), episodes, films, showCount: y.shows.length,
    topShows: topShows.slice(0, 5), topFilms: y.films.slice(0, 5).map((f) => ({ name: f.name, stars: f.stars, poster: pic(f.key) })),
    posters: [...new Set([...topShows.slice(0, 12).map((s) => s.poster), ...y.films.slice(0, 12).map((f) => pic(f.key))].filter((x): x is string => !!x))],
    genre: g && tagged ? { name: g[0], share: Math.round((g[1] / tagged) * 100) } : null,
    activeDays: b.activeDays, longestRun: b.longestStreak, runDays: longestRun([...perDay.keys()].sort(), b.longestStreak), perDay,
    type: watchingType({
      episodes, films, newShows: y.newShows, continuedShows: y.shows.length - y.newShows, longestStreak: b.longestStreak, activeDays: b.activeDays,
      biggestDay: { count: b.biggestDay, date: b.biggestDayDate }, topShows: topShows as never,
      lateShare: timed.length ? timed.filter((p) => p.hour! >= 22 || p.hour! < 4).length / timed.length : 0, maxFilmsInDay: Math.max(0, ...filmsOn.values()),
    }, total),
  };
}

function longestRun(days: string[], n: number): string[] {
  let run: string[] = [];
  for (const d of days) {
    run = run.length && +new Date(d + 'T00:00Z') - +new Date(run[run.length - 1]! + 'T00:00Z') === 864e5 ? [...run, d] : [d];
    if (run.length === n) return run;
  }
  return run;
}
