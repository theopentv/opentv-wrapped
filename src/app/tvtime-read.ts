// From the OpenTV app (packages/tvtime-export/src/read.ts): only what this page uses. https://github.com/mahmoodbashar08/opentv
import { Row, ExportReader } from './tvtime-archive';

/**
 * Is this row of the LEGACY `tracking-prod-records.csv` an episode watch?
 *
 * The legacy file holds the 2021-era watches, and some of them never made it
 * into v2. It also holds watches TV Time's own migration deliberately dropped,
 * so whether to believe a legacy row is the caller's decision — the README
 * explains the rule this app uses.
 */
export function isV1EpisodeWatch(r: Row): boolean {
  return !!(r.type === 'watch' && r.entity_type === 'episode' && r.series_id && r.episode_number && r.season_number);
}

/**
 * A storage name for a film, disambiguated when two genuinely different films
 * share a title.
 *
 * A name is the only identity most of the export gives a film, so "Ghostbusters"
 * (1984) and "Ghostbusters" (2016) overwrite each other — five films were
 * silently lost from a real 546-film export that way. When the source tells us
 * they are different works (different ids), the later one takes a year suffix,
 * which is how TV Time itself disambiguates.
 */
export function disambiguatedMovieName(title: string, year: string | null | undefined, taken: Set<string>): string {
  const base = title.trim();
  if (!taken.has(base.toLowerCase())) return base;
  const y = (year ?? '').trim().slice(0, 4);
  if (/^\d{4}$/.test(y) && !taken.has(`${base} (${y})`.toLowerCase())) return `${base} (${y})`;
  for (let n = 2; n < 50; n++) {
    const alt = `${base} (${n})`;
    if (!taken.has(alt.toLowerCase())) return alt;
  }
  return base;
}

export type ExportMovie = {
  name: string;
  /** null for a film that is only on the watchlist */
  watchedAt: string | null;
  /** when it went on the watchlist; null for a watched film */
  addedAt: string | null;
  runtime: number | null;
  rewatches: number;
  /** the day of each 'rewatch' event row, oldest first — TV Time kept them; empty when it did not */
  rewatchDates: string[];
  tvdbId: number | null;
  year: string | null;
};

export type ExportMovies = {
  /** watched films first (latest watch wins), then the watchlist */
  movies: ExportMovie[];
  /** what the file held before any parsing narrowed it — for reporting gaps */
  audit: { watchRows: number; watchTitles: Set<string>; namelessWatchRows: number };
};

/**
 * Watched films and the watchlist, from the legacy tracking file (films never
 * moved to v2).
 *
 * Rewatches arrive in their own row types — 'rewatch' (one per event, with a
 * running count) and 'rewatch_count' (the total) — and the largest is taken.
 * The browser-extension export puts the total inline on the watch row instead;
 * either is read.
 *
 * A to-watch row for a film that also has a watch row is NOT a second film,
 * even when the watch was renamed by `disambiguatedMovieName` ("Dune" watched
 * becomes "Dune (2021)", and the raw "Dune" to-watch row must not re-add it).
 */
export function readMovies(v1Rows: readonly Row[]): ExportMovies {
  const movieMap = new Map<string, ExportMovie>();
  const watchTitles = new Set<string>();
  let watchRows = 0;
  let namelessWatchRows = 0;
  const movieIdOfName = new Map<string, number>();
  const takenMovieNames = new Set<string>();
  const nameFor = (title: string, tvdbId: number | null, year: string | null): string => {
    const known = movieIdOfName.get(title);
    if (tvdbId && known && known !== tvdbId) {
      const alt = disambiguatedMovieName(title, year, takenMovieNames);
      takenMovieNames.add(alt.toLowerCase());
      return alt;
    }
    takenMovieNames.add(title.toLowerCase());
    if (tvdbId && !known) movieIdOfName.set(title, tvdbId);
    return title;
  };
  for (const r of v1Rows) {
    if (r.type === 'watch' && r.entity_type === 'movie') {
      watchRows++;
      if (r.movie_name) watchTitles.add(r.movie_name);
      else namelessWatchRows++;
    }
    if (r.type !== 'watch' || !r.movie_name) continue;
    const key = nameFor(r.movie_name, Number(r.movie_tvdb_id) || null, r.movie_year || null);
    const cur = movieMap.get(key);
    const at = r.created_at || '';
    if (!cur || (cur.watchedAt ?? '') < at) {
      movieMap.set(key, {
        name: key,
        watchedAt: at,
        addedAt: null,
        tvdbId: Number(r.movie_tvdb_id) || cur?.tvdbId || null,
        year: r.movie_year || cur?.year || null,
        runtime: r.runtime ? Number(r.runtime) : (cur?.runtime ?? null),
        rewatches: Math.max(cur?.rewatches ?? 0, Number(r.rewatch_count || 0)),
        rewatchDates: [],
      });
    }
  }
  for (const r of v1Rows) {
    if ((r.type === 'rewatch' || r.type === 'rewatch_count') && r.movie_name) {
      const cur = movieMap.get(r.movie_name);
      if (cur) cur.rewatches = Math.max(cur.rewatches, Number(r.rewatch_count || 0));
      if (cur && r.type === 'rewatch' && r.created_at && !cur.rewatchDates.includes(r.created_at)) cur.rewatchDates.push(r.created_at);
    }
  }
  for (const r of v1Rows) {
    if (r.type !== 'towatch' || !r.movie_name) continue;
    if (movieMap.has(r.movie_name) || takenMovieNames.has(r.movie_name.toLowerCase())) continue;
    movieMap.set(r.movie_name, {
      name: r.movie_name,
      watchedAt: null,
      addedAt: r.created_at || '',
      runtime: null,
      rewatches: 0,
      rewatchDates: [],
      tvdbId: Number(r.movie_tvdb_id) || null,
      year: r.movie_year || null,
    });
  }
  for (const m of movieMap.values()) {
    m.rewatchDates.sort();
    // a count the events cannot reach is still a count: the dates fill what they can
    m.rewatches = Math.max(m.rewatches, m.rewatchDates.length);
  }
  return { movies: [...movieMap.values()], audit: { watchRows, watchTitles, namelessWatchRows } };
}

/**
 * TV Time rates on a 0..3 scale (BAD, GOOD, GREAT, WOW) for BOTH episodes and
 * films — verified against real exports (no 4s among 150+ votes). The same
 * files also carry a legacy 26..30 five-level scale (28 = GOOD, 29 = GREAT).
 * Both are answered here as one to five stars.
 *
 * Emotion ids 28..39 exist ONLY in the emotions files; the overlap with the
 * legacy rating ids is coincidence, the id spaces are per-file.
 */
const VOTE_TO_STARS: Record<number, number> = { 0: 1, 1: 3, 2: 4, 3: 5 };

const LEGACY_TO_STARS: Record<number, number> = { 26: 1, 27: 2, 28: 3, 29: 4, 30: 5 };

export const ratingStars = (v: number): number | null => VOTE_TO_STARS[v] ?? LEGACY_TO_STARS[v] ?? null;

/** The number at the end of a `vote_key` ("…-episode-1234-2" → 2). */
export const voteValue = (voteKey: string | undefined): number => Number((voteKey || '').split('-').pop());

/** Film ratings, by film name, one to five stars. */
export function readMovieRatings(rows: readonly Row[]): { name: string; stars: number }[] {
  return rows
    .map((r) => ({ name: (r.movie_name || '').trim(), stars: ratingStars(voteValue(r.vote_key)) }))
    .filter((r): r is typeof r & { stars: number } => !!r.name && r.stars != null);
}

/**
 * Not every TV Time export is the GDPR one. A browser extension wrote
 * `tvtime-series-<date>.csv`, `tvtime-series-episodes-<date>.csv` and
 * `tvtime-movies-<date>.csv`; this maps them onto the GDPR files' columns so
 * every reader above takes them unchanged. Each pile is empty when its file is
 * absent.
 */
export function readCommunityExport(x: Pick<ExportReader, 'communityCsv'>): { showRows: Row[]; episodeRows: Row[]; movieRows: Row[] } {
  const showRows = x.communityCsv('tvtime-series', 'episodes').map((r) => ({
    tv_show_id: r.tvdb_id,
    tv_show_name: r.title,
    // "stopped"/"stopped_watching" → archived; everything else stays followed
    is_followed: '1',
    is_favorited: '0',
    archived: (r.status || '').toLowerCase().includes('stop') ? '1' : '0',
  }));
  const episodeRows = x
    .communityCsv('tvtime-series-episodes')
    .filter((r) => r.is_watched?.toLowerCase() === 'true')
    .map((r) => ({
      s_id: r.series_tvdb_id,
      season_number: r.season,
      episode_number: r.episode,
      created_at: r.watched_at,
      rewatch_count: r.rewatch_count,
      series_name: r.title,
    }));
  // watched → a watch row; not yet watched → a watchlist (towatch) row
  const movieRows = x.communityCsv('tvtime-movies').map((r) => {
    const watched = r.is_watched?.toLowerCase() === 'true';
    return {
      type: watched ? 'watch' : 'towatch',
      entity_type: 'movie',
      movie_name: r.title,
      // the extension knows exactly which film this is — every row in a real
      // export had both, and they spare the matcher a guess
      movie_tvdb_id: r.tvdb_id,
      movie_year: r.year,
      created_at: watched ? r.watched_at || r.created_at : r.created_at,
      // the total rides inline on the watched row (GDPR uses separate rows)
      rewatch_count: (watched && r.rewatch_count) || '0',
    };
  });
  return { showRows, episodeRows, movieRows };
}
