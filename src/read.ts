/** A file somebody exported → the rows the app itself reads. The parsers are the app's own. */
import { strFromU8, unzipSync } from 'fflate';
import { bingersRows, bingersTable, bingersTableKind, bingersTmdbOnlyShows, cp1252, imdbRows, isImdbCsv, sofaTimeItems, sofaTimeRows, type BingersTables } from './app/foreign-import';
import { exportReader, isV1EpisodeWatch, readCommunityExport, readMovieRatings, readMovies } from './app/tvtime-export';
import { ratingFromStars } from './app/star-rating';
import { classifyForeignJson, detectForeignSource, isLetterboxdImportCsv, letterboxdImportRows, letterboxdRows, simklRows, traktRows, type ForeignRows } from './app/foreign-import';
import { isSimklCsv, parseCsv } from './app/pure';

export type Source = 'trakt' | 'simkl' | 'letterboxd' | 'tvtime' | 'imdb' | 'bingers' | 'sofatime' | 'serializd';
/** Bingers and Sofa Time can name a show by its TMDB id alone. Rows need one number, so those start here; the lookup takes it off again. */
export const TMDB_FROM = 1e9;
/** What went wrong, as a key the page has a sentence for. */
export class Unreadable extends Error {}

const MAX = 300 * 1024 * 1024; // unpacked; a zip bomb stops here instead of taking the tab with it

export function readExport(name: string, bytes: Uint8Array): { source: Source; rows: ForeignRows } {
  let files: Record<string, Uint8Array> = {};
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
    let total = 0;
    try {
      const open = (b: Uint8Array, kind: RegExp) => unzipSync(b, { filter: (f) => kind.test(f.name) && !f.name.includes('__MACOSX') && (total += f.originalSize) < MAX });
      files = open(bytes, /\.(csv|json)$/i);
      // some downloads are a ZIP inside a ZIP
      if (!Object.keys(files).length) for (const inner of Object.values(open(bytes, /\.zip$/i))) Object.assign(files, open(inner, /\.(csv|json)$/i));
    } catch {
      throw new Unreadable('broken');
    }
  } else files = { [name]: bytes };

  const has = (r: ForeignRows) => r.episodeRows.length + r.movieRows.length > 0;
  const old = tvTime(files);
  if (old && has(old)) return { source: 'tvtime', rows: old };

  const jsons: Record<string, unknown> = {};
  const csvs: Record<string, Record<string, string>[]> = {};
  for (const [k, b] of Object.entries(files)) {
    if (/\.json$/i.test(k)) {
      try { jsons[k] = JSON.parse(strFromU8(b)); } catch { /* one bad file does not refuse the rest */ }
    } else if (/\.csv$/i.test(k)) {
      const text = strFromU8(b);
      if (isSimklCsv(text.slice(0, 64))) throw new Unreadable('simklCsv');
      // Letterboxd's ZIP also has a deleted/diary.csv and a likes/ folder: what somebody took back is not their year
      if (/(^|\/)(deleted|orphaned|likes|lists)\//i.test(k)) continue;
      const table = parseCsv(text);
      // IMDb's older files are not UTF-8, and a film's name read wrong finds no poster
      csvs[k.split('/').pop()!] = table[0] && isImdbCsv(Object.keys(table[0])) && text.includes('\uFFFD') ? parseCsv(cp1252(b)) : table;
    }
  }
  const list = Object.values(jsons);
  if (list.length) {
    const sofa = sofaTimeItems(jsons);
    if (sofa.length) { const rows = sofaTimeRows(sofa, byTmdb(sofa.filter((i) => i.kind === 'show').map((i) => i.tmdb))); if (has(rows)) return { source: 'sofatime', rows }; }
    const found = classifyForeignJson(list);
    if (found?.source === 'trakt') { const rows = traktRows(found.payload); if (has(rows)) return { source: 'trakt', rows }; }
    if (found?.source === 'simkl') { const rows = simklRows(found.json); if (has(rows)) return { source: 'simkl', rows }; }
  }
  const names = Object.keys(csvs);
  if (names.length) {
    const t: BingersTables = { library: [], watches: [], ratings: [], lists: [] };
    for (const c of Object.values(csvs)) { const kind = c[0] && bingersTableKind(Object.keys(c[0])); if (kind) t[kind].push(...bingersTable(c)); }
    if (t.watches.length) { const rows = bingersRows(t, byTmdb(bingersTmdbOnlyShows(t).map((s) => s.showId))); if (has(rows)) return { source: 'bingers', rows }; }
    for (const c of Object.values(csvs)) { const rows = extractor(c); if (rows && has(rows)) return { source: 'serializd', rows }; }
    const imdb = Object.values(csvs).filter((c) => c[0] && isImdbCsv(Object.keys(c[0]))).map(imdbRows);
    if (imdb.length) return { source: 'imdb', rows: { showRows: [], episodeRows: [], movieRows: imdb.flatMap((r) => r.movieRows), movieRatings: imdb.flatMap((r) => r.movieRatings) } };
    // one file out of the ZIP, under whatever name the browser gave it: its columns say which it is
    if (names.length === 1) {
      const cols = Object.keys(csvs[names[0]!]![0] ?? {}).map((c) => c.trim().toLowerCase());
      if (cols.includes('letterboxd uri') && cols.includes('name')) { const rows = letterboxdRows({ [cols.includes('watched date') ? 'diary.csv' : 'watched.csv']: csvs[names[0]!]! }); if (has(rows)) return { source: 'letterboxd', rows }; }
    }
    if (detectForeignSource(names) === 'letterboxd') { const rows = letterboxdRows(csvs); if (has(rows)) return { source: 'letterboxd', rows }; }
    for (const t of Object.values(csvs)) if (t[0] && isLetterboxdImportCsv(Object.keys(t[0]))) { const rows = letterboxdImportRows(t); if (has(rows)) return { source: 'letterboxd', rows }; }
  }
  throw new Unreadable('unknown');
}

const byTmdb = (ids: number[]) => new Map(ids.map((id) => [id, { tvdbId: TMDB_FROM + id, name: '' }]));

/** Serializd has no export of its own; this is the CSV of the browser extension "Serializd Data Extractor" (by Bingeboxd): one row per thing, shows by TMDB id. */
function extractor(table: Record<string, string>[]): ForeignRows | null {
  const cols = Object.keys(table[0] ?? {});
  if (!['type', 'media_type', 'tmdb_id', 'watched_at'].every((c) => cols.includes(c))) return null;
  const seen = table.filter((r) => (r.type === 'watch' || r.type === 'rewatch') && r.media_type === 'episode' && +r.tmdb_id! > 0);
  return { showRows: [], movieRows: [], movieRatings: [], episodeRows: seen.map((r) => ({ s_id: String(TMDB_FROM + +r.tmdb_id!), series_name: r.title ?? '', season_number: r.season ?? '', episode_number: r.episode ?? '', created_at: r.watched_at ?? '' })) };
}

/** TV Time: the ZIP it emailed, or the browser extension's CSVs. The same rules the app imports by. */
function tvTime(files: Record<string, Uint8Array>): ForeignRows | null {
  const names = Object.keys(files).map((k) => k.split('/').pop()!.toLowerCase());
  const x = exportReader(files);
  if (names.some((n) => n.startsWith('tvtime-series') || n.startsWith('tvtime-movies'))) return { ...readCommunityExport(x), movieRatings: [] };
  if (!names.some((n) => n.startsWith('tracking-prod-records'))) return null;
  const v1 = x.csv('tracking-prod-records.csv'), v2 = x.csv('tracking-prod-records-v2.csv').filter((r) => r.s_id && r.episode_number && r.season_number);
  // the older file repeats the newer one, and a show only the older one knows was dropped by TV Time itself
  const at = (show: string, s: string, e: string) => `${+show}|${+s}|${+e}`;
  const seen = new Set(v2.map((r) => at(r.s_id!, r.season_number!, r.episode_number!))), shows = new Set(v2.map((r) => +r.s_id!));
  const older = v1.filter((r) => isV1EpisodeWatch(r) && (!v2.length || shows.has(+r.series_id!)) && !seen.has(at(r.series_id!, r.season_number!, r.episode_number!)));
  return {
    showRows: x.csv('user_tv_show_data.csv'),
    episodeRows: [...v2, ...older.map((r) => ({ ...r, s_id: r.series_id! }))],
    movieRows: readMovies(v1).movies.flatMap((m) => [m.watchedAt, ...m.rewatchDates].filter((d): d is string => !!d).map((d) => ({ type: 'watch', entity_type: 'movie', movie_name: m.name, movie_year: m.year ?? '', created_at: d }))),
    movieRatings: readMovieRatings(x.csv('ratings-live-votes.csv')).flatMap((r) => { const ten = ratingFromStars(r.stars); return ten == null ? [] : [{ name: r.name, ten }]; }),
  };
}
