// From the OpenTV app (src/foreign-import.ts): only what this page uses. https://github.com/mahmoodbashar08/opentv
import { disambiguatedMovieName } from './pure';
import { ratingFromTen, ratingFromStars } from './star-rating';

/** The GDPR-shaped rows the importer consumes. Strings throughout, as CSV. */
export type ForeignRows = {
  /** `user_tv_show_data.csv` shape — one per tracked show. */
  showRows: Record<string, string>[];
  /** `tracking-prod-records-v2.csv` shape — one per episode watch. */
  episodeRows: Record<string, string>[];
  /** `tracking-prod-records.csv` shape — watches, rewatches and watchlist. */
  movieRows: Record<string, string>[];
  /** Film ratings OUT OF TEN, the scale `movies.stars` holds since 2.0.0 —
   *  so a Letterboxd 3.5 arrives as 7 and a Trakt 7 stays 7. */
  movieRatings: { name: string; ten: number }[];
  /**
   * Episode scores OUT OF TEN, the scale `episode_ratings.stars` holds since
   * 2.0.0, keyed by show NAME because that is how the GDPR votes file arrives
   * and how the importer places them. Only Serializd rates episodes at all;
   * the other sources leave this out.
   */
  episodeRatings?: { name: string; season: number; episode: number; ten: number }[];
  /** Reviews as rows of the comments table: `entity` is "Show" or "Show S1E2". Serializd only. */
  comments?: { entity: string; text: string; date: string }[];
  /** Private notes (Simkl's memos), never published: a show's whole-show note
   *  is season -1 / episode -1, the same key the notes screen writes. */
  notes?: { shows: { showId: number; season: number; episode: number; text: string }[]; movies: { movie: string; text: string }[] };
  /** A film's TMDB id where the file names it (Simkl), so the importer asks
   *  for that film instead of searching its title: Simkl names anime films in
   *  romaji ("Sen to Chihiro no Kamikakushi"), which no title search finds. */
  movieTmdb?: { name: string; tmdbId: number }[];
  /** A film's Letterboxd link (boxd.it/…), whose page names its TMDB id: the
   *  film's ground truth since 2.4.8 (only a same-title tie before). `title`
   *  is the film's own title when `name` had to be told apart from a twin
   *  ("Banana (2010)" beside "Banana"), so the search still asks for "Banana". */
  movieLetterboxd?: { name: string; uri: string; title?: string }[];
  /** Episode emotions as the app's own index, `EMOTION_NAMES` order, keyed by
   *  show NAME like the ratings. Bingers only. */
  episodeEmotions?: { name: string; season: number; episode: number; emotion: number }[];
  /** A film's emotions as the `emotions` table holds them: that index + 28. */
  movieEmotions?: { name: string; value: number }[];
  /** "Who was your favourite?" by the character's NAME (Bingers). One per
   *  episode and one per film, because that is all the app's tables hold. */
  episodeCharacters?: { name: string; season: number; episode: number; character: string }[];
  movieCharacters?: { movie: string; character: string }[];
  /** Rows in the shape of TV Time's `lists-prod-lists.csv` — custom lists and
   *  the two favourites rows — so the importer's own list code places them. */
  listRows?: Record<string, string>[];
};

/** A day, as the importer's `created_at` wants it. Letterboxd gives 'YYYY-MM-DD'. */
function stamp(day: string | undefined): string {
  const d = (day ?? '').trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(d) ? `${d} 12:00:00` : d;
}

/*
 * ALREADY PARSED BY `parseCsv`, deliberately. A second CSV parser here would
 * be a second thing to get quoting wrong, and film titles are full of commas
 * — "The Good, the Bad and the Ugly" splits into three columns under any
 * parser that merely cuts on commas. Headers are lowercased because
 * Letterboxd writes "Watched Date" and this reads it as one key.
 */
const LBX_TABLES = ['diary', 'watched', 'watchlist', 'ratings'] as const;

function lbxTable(files: Record<string, Record<string, string>[]>, name: string): Record<string, string>[] {
  const key = Object.keys(files).find((k) => k.toLowerCase().endsWith(`${name}.csv`));
  if (!key) return [];
  return files[key].map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k.trim().toLowerCase(), (v ?? '').trim()])));
}

/*
 * EACH ROW'S STORAGE NAME (2.4.8). A film is its TMDB id when its link was
 * resolved (`idOf`), else its year; a row whose link did not answer joins the
 * resolved film of its year. One film under a name: the name, untouched. Two
 * or more: the first keeps it and the others take a year suffix, the way
 * `readMovies` already tells TV Time's "Ghostbusters" apart. Offline that still
 * splits by year, and two same-year films stay one row, as before.
 */
function letterboxdNamer(
  tables: Record<string, Record<string, string>[]>,
  idOf: (uri: string) => number | null,
): (r: Record<string, string>) => string {
  const all = Object.values(tables).flat().filter((r) => r.name);
  const byName = new Map<string, Record<string, string>[]>();
  for (const r of all) byName.set(r.name.toLowerCase(), [...(byName.get(r.name.toLowerCase()) ?? []), r]);
  const taken = new Set(all.map((r) => r.name.toLowerCase()));
  const named = new Map<Record<string, string>, string>();
  for (const rs of byName.values()) {
    const raw = (r: Record<string, string>) => {
      const id = r['letterboxd uri'] ? idOf(r['letterboxd uri']) : null;
      return id ? `t:${id}` : `y:${r.year ?? ''}`;
    };
    const idYear = new Map<string, string>();
    for (const r of rs) if (raw(r).startsWith('t:') && !idYear.has(raw(r))) idYear.set(raw(r), r.year ?? '');
    const ident = (r: Record<string, string>) => {
      const k = raw(r);
      return k.startsWith('t:') ? k : ([...idYear].find(([, y]) => y === (r.year ?? ''))?.[0] ?? k);
    };
    const order = [...new Set(rs.map(ident).filter((k) => k !== 'y:'))];
    if (order.length < 2) continue;
    const base = rs[0].name;
    const nameOfKey = new Map<string, string>([[order[0], base]]);
    for (const k of order.slice(1)) {
      const alt = disambiguatedMovieName(base, rs.find((r) => ident(r) === k)?.year, taken);
      taken.add(alt.toLowerCase());
      nameOfKey.set(k, alt);
    }
    // no year and no link: the first film, rather than a third one
    for (const r of rs) named.set(r, nameOfKey.get(ident(r)) ?? base);
  }
  return (r) => named.get(r) ?? r.name;
}

/**
 * LETTERBOXD — a plain CSV export, and the cheapest of the three by a distance:
 * no OAuth, no API key, no rate limit, no application to register. The user
 * downloads a ZIP from their settings and hands it over.
 *
 * FILMS ONLY, which is the honest limit and has to be said out loud before
 * somebody imports and finds half an app. Letterboxd does not track television,
 * so a person arriving this way brings their films and none of their shows.
 *
 * FOUR FILES, and `diary.csv` is the valuable one: `watched.csv` knows only
 * THAT you saw something, while the diary knows WHEN — including rewatches as
 * separate dated entries. A tracker whose whole argument is that it remembers
 * the day should prefer the file with the days in it.
 */
export function letterboxdRows(
  files: Record<string, Record<string, string>[]>,
  idOf: (uri: string) => number | null = () => null,
): ForeignRows {
  const rows: ForeignRows = { showRows: [], episodeRows: [], movieRows: [], movieRatings: [] };
  const tables = Object.fromEntries(LBX_TABLES.map((t) => [t, lbxTable(files, t)])) as Record<(typeof LBX_TABLES)[number], Record<string, string>[]>;
  const table = (name: (typeof LBX_TABLES)[number]) => tables[name];
  const nameOf = letterboxdNamer(tables, idOf);
  const titles = new Map<string, string>();

  /*
   * THE DIARY FIRST, THEN WATCHED for anything the diary never mentioned.
   *
   * Somebody who logged films for years has both: the diary carries the dates
   * and the rewatches, and `watched.csv` carries everything they ever ticked
   * including the ones they added before they kept a diary. Taking the diary
   * first means a film seen three times arrives with three dates rather than
   * one, and taking watched.csv afterwards means nothing is dropped.
   */
  const seen = new Set<string>();
  const keyOf = (name: string, year: string) => `${name.toLowerCase()}|${year}`;

  for (const r of table('diary')) {
    if (!r.name) continue;
    const name = nameOf(r);
    // ONLY A FIRST WATCH COUNTS AS SEEN (8 Oct). A film whose diary holds
    // nothing but a rewatch was marked seen here, so its watched.csv row was
    // skipped — and a rewatch with no watch under it imported as nothing: the
    // film was simply missing from the library.
    if (r.rewatch !== 'Yes') seen.add(keyOf(name, r.year ?? ''));
    rows.movieRows.push({
      // A REWATCH IS ITS OWN ROW TYPE, exactly as the GDPR export models it, so
      // the film keeps one watch and a rewatch count rather than appearing
      // three times in the library.
      type: r.rewatch === 'Yes' ? 'rewatch' : 'watch',
      entity_type: 'movie',
      movie_name: name,
      movie_year: r.year ?? '',
      // 'Watched Date' is when they say they saw it; 'Date' is when they logged
      // it. The first is the truth the archive is for.
      created_at: stamp(r['watched date'] || r.date),
    });
  }

  for (const r of table('watched')) {
    const name = r.name && nameOf(r);
    if (!name || seen.has(keyOf(name, r.year ?? ''))) continue;
    seen.add(keyOf(name, r.year ?? ''));
    rows.movieRows.push({
      type: 'watch',
      entity_type: 'movie',
      movie_name: name,
      movie_year: r.year ?? '',
      created_at: stamp(r.date),
    });
  }

  for (const r of table('watchlist')) {
    if (!r.name) continue;
    rows.movieRows.push({
      type: 'towatch',
      entity_type: 'movie',
      movie_name: nameOf(r),
      movie_year: r.year ?? '',
      created_at: stamp(r.date),
    });
  }

  /*
   * HALF STARS ARRIVE AS HALF STARS (2.0.0). Letterboxd runs 0.5–5 and films
   * here are now out of ten, so 3.5 is 7 exactly. Until 2.0.0 the half had to
   * go somewhere and went up, which made 3.5 and 4 the same film.
   */
  for (const r of table('ratings')) {
    const ten = ratingFromStars(Number(r.rating));
    if (!r.name || ten == null) continue;
    rows.movieRatings.push({ name: nameOf(r), ten });
  }

  // watched.csv's link is the film itself; a diary link is a log entry, one
  // redirect further, so watched wins.
  const uris = new Map<string, string>();
  for (const r of [...table('diary'), ...table('watchlist'), ...table('watched')]) {
    if (!r.name || !r['letterboxd uri']) continue;
    const name = nameOf(r);
    uris.set(name, r['letterboxd uri']);
    if (name !== r.name) titles.set(name, r.name);
  }
  if (uris.size) rows.movieLetterboxd = [...uris].map(([name, uri]) => (titles.has(name) ? { name, uri, title: titles.get(name) } : { name, uri }));

  return rows;
}

/** A day as `created_at` wants it, from the handful of shapes IMDb has used. */
function imdbDay(raw: string | undefined): string {
  const v = (raw ?? '').trim();
  if (!v) return '';
  if (/^\d{4}-\d{2}-\d{2}/.test(v)) return `${v.slice(0, 10)} 12:00:00`;
  const months = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ');
  // '24 Sep 2026' / 'Sep 24, 2026' — the pre-2018 exports and some locales.
  const named = /^(?:(\d{1,2})\s+)?([a-z]{3})[a-z]*\.?\s+(?:(\d{1,2}),?\s+)?(\d{4})$/i.exec(v);
  if (named) {
    const m = months.indexOf(named[2].toLowerCase());
    const day = named[1] ?? named[3];
    if (m >= 0 && day) {
      return `${named[4]}-${String(m + 1).padStart(2, '0')}-${day.padStart(2, '0')} 12:00:00`;
    }
  }
  // 'M/D/YYYY', IMDb's old "Release Date (month/day/year)".
  const slash = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(v);
  if (slash) {
    return `${slash[3]}-${slash[1].padStart(2, '0')}-${slash[2].padStart(2, '0')} 12:00:00`;
  }
  /* UNDATED RATHER THAN WRONGLY DATED. A date nobody can parse must not become
     today's: the whole point of the archive is the day, and inventing one is
     worse than admitting there isn't one. */
  return '';
}

/**
 * THE LETTERBOXD *IMPORT* SHAPE, which is not the shape `letterboxdRows`
 * reads — and the distinction is the whole reason this exists.
 *
 * Letterboxd's EXPORT is four files (`diary.csv`, `watched.csv`,
 * `ratings.csv`, `watchlist.csv`) with the columns `Name`, `Date`, `Watched
 * Date`, `Rewatch`. Letterboxd's IMPORT is ONE file with `Title`, `Year`,
 * `Rating`, `WatchedDate`, `imdbID`, `tmdbID`. Same company, different
 * vocabulary; reading one with the other's keys yields a file of blank names
 * and an import that reports zero.
 *
 * WHY THE IMPORT SHAPE MATTERS MORE. It is the interchange format the whole
 * ecosystem writes: it is what the JustWatch browser extension produces —
 * JustWatch has no export of its own, which is the finding that killed the
 * idea of a JustWatch parser — and what a dozen other "get your list out of X"
 * tools produce, because Letterboxd is where people were taking their lists.
 * Supporting one documented format reaches all of them.
 *
 * FILMS ONLY, like everything that comes through Letterboxd's shape.
 */
const LBX_MARKERS = ['watcheddate', 'letterboxduri', 'letterboxd uri', 'rating10', 'imdbid', 'tmdbid'];

/** One row per film, so it is detected on its columns like the IMDb one. */
export function isLetterboxdImportCsv(header: readonly string[]): boolean {
  const keys = new Set(header.map((h) => h.trim().toLowerCase()));
  // `Const` is IMDb's, and an IMDb export also carries a `Title`. Whichever
  // detector runs first must not answer for the other's file.
  if (keys.has('const')) return false;
  if (!keys.has('title')) return false;
  return LBX_MARKERS.some((m) => keys.has(m));
}

/** The single-file CSV normalised to the keys the ZIP namer reads (its column
 *  is `Title`, the export's is `Name`), so one code path splits twins (2.4.8). */
function lbxImportNorm(table: readonly Record<string, string>[]): Record<string, string>[] {
  return table.map((raw) => {
    const r: Record<string, string> = {};
    for (const [k, v] of Object.entries(raw)) r[k.trim().toLowerCase()] = (v ?? '').trim();
    return {
      name: r.title ?? '',
      year: r.year ?? '',
      'letterboxd uri': r.letterboxduri || r['letterboxd uri'] || '',
      watcheddate: r.watcheddate || r['watched date'] || '',
      rating10: r.rating10 ?? '',
      rating: r.rating ?? '',
    };
  });
}

export function letterboxdImportRows(
  table: readonly Record<string, string>[],
  idOf: (uri: string) => number | null = () => null,
): ForeignRows {
  const rows: ForeignRows = { showRows: [], episodeRows: [], movieRows: [], movieRatings: [] };
  const norm = lbxImportNorm(table);
  // Two films of one title become two rows ("Banana (2010)"), the second found
  // by its link through `idOf`; one title, one row, as before (2.4.8).
  const nameOf = letterboxdNamer({ all: norm }, idOf);

  for (const r of norm) {
    const title = r.name;
    if (!title) continue;
    const name = nameOf(r);
    const year = r.year;
    const uri = r['letterboxd uri'];
    // The storage name differs from the title only for a split twin: the lookup
    // still searches and links by the film's real title.
    if (uri) (rows.movieLetterboxd ??= []).push(name !== title ? { name, uri, title } : { name, uri });

    /* RATING10 FIRST. A file that carries both is giving the same opinion at
       two resolutions, and ten points survives the trip better: 3.5 stars is
       7, and reading the 3.5 means deciding where the half goes all over
       again. */
    const ten = ratingFromTen(Number(r.rating10)) ?? ratingFromStars(Number(r.rating));
    const watched = r.watcheddate;

    /*
     * A DATE OR A SCORE MEANS WATCHED; NEITHER MEANS WATCHLIST.
     *
     * This format carries no "seen" flag, so the evidence is what is in the
     * row. A watchlist export from any of these tools is titles and years and
     * nothing else, which is exactly the row that falls through to `towatch`.
     */
    if (watched || ten != null) {
      rows.movieRows.push({ type: 'watch', entity_type: 'movie', movie_name: name, movie_year: year, created_at: imdbDay(watched) });
      if (ten != null) rows.movieRatings.push({ name, ten });
      continue;
    }

    rows.movieRows.push({ type: 'towatch', entity_type: 'movie', movie_name: name, movie_year: year, created_at: '' });
  }

  return rows;
}

/** What a foreign export turned out to be, for the screen that reports it. */
export type ForeignSource = 'letterboxd' | 'simkl' | 'trakt' | 'serializd';

/**
 * Which service a ZIP came from, by the files inside it.
 *
 * BY CONTENT, NEVER BY FILE NAME. People rename downloads, and a ZIP called
 * "letterboxd.zip" that holds a TV Time export must import as TV Time. The
 * signature is the header row, which nobody edits.
 */
export function detectForeignSource(names: readonly string[]): ForeignSource | null {
  const lower = names.map((n) => (n.split('/').pop() ?? '').toLowerCase());
  if (lower.some((n) => n === 'diary.csv' || n === 'watched.csv') && lower.some((n) => n === 'ratings.csv')) {
    return 'letterboxd';
  }
  return null;
}

/**
 * Trakt and Simkl both export JSON, so their signature is a SHAPE rather than a
 * header row — but the rule is the same one, and for the same reason: a ZIP
 * called "trakt.zip" holding a Simkl backup must import as Simkl.
 *
 * A Simkl backup is ONE object with `shows`, `movies` or `anime` in it. A Trakt
 * export is SEVERAL arrays, one per file, and which array is which is knowable
 * from what its items carry — `watched_at` is a watch, `listed_at` is a
 * watchlist entry, `rated_at` is a rating. So a renamed file still lands in the
 * right pile, which is the whole point of not reading the name.
 */
export type ForeignJson =
  | { source: 'simkl'; json: unknown }
  | { source: 'trakt'; payload: TraktPayload }
  | { source: 'serializd'; records: SerializdRecord[] }
  | null;

export type TraktPayload = {
  history?: ForeignItem[];
  watchlist?: ForeignItem[];
  ratings?: ForeignItem[];
};

const isObject = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v);

/** Does this array look like Trakt/Simkl items rather than somebody else's JSON? */
function looksForeign(items: unknown[]): boolean {
  return items.some(
    (it) => isObject(it) && ('show' in it || 'movie' in it || 'episode' in it || 'ids' in it),
  );
}

export function classifyForeignJson(parsed: readonly unknown[]): ForeignJson {
  /*
   * SERIALIZD FIRST, by the records its walker recognises — `showId`,
   * `dateAdded`, `episodeNumber`, words neither Trakt nor Simkl ever write, so
   * their files yield nothing here and fall through. Ahead of Simkl because
   * Simkl is known by a top-level `shows` array, and a Serializd export that
   * wraps its records in one would otherwise be read as Simkl and import
   * nothing. Every JSON in the ZIP pools into one list: a context dump beside
   * an episode dump is one library.
   */
  const records = parsed.flatMap((j) => serializdRecords(j));
  if (records.length > 0) return { source: 'serializd', records };

  // Simkl next: one object that carries the lists by name.
  for (const j of parsed) {
    if (!isObject(j)) continue;
    const lists = ['shows', 'movies', 'anime'].filter((k) => Array.isArray(j[k]));
    if (lists.length > 0) return { source: 'simkl', json: j };
  }

  const payload: TraktPayload = {};
  for (const j of parsed) {
    if (!Array.isArray(j) || !looksForeign(j)) continue;
    const items = j as ForeignItem[];
    // Sorted by the field that is present, most specific first: a rating row
    // carries `rated_at`, a watchlist row `listed_at`, and a watch the date it
    // happened. Anything else is left alone rather than guessed at.
    if (items.some((it) => it?.rated_at != null || it?.rating != null)) {
      payload.ratings = [...(payload.ratings ?? []), ...items];
    } else if (items.some((it) => it?.listed_at != null)) {
      payload.watchlist = [...(payload.watchlist ?? []), ...items];
    } else if (items.some((it) => it?.watched_at != null || it?.last_watched_at != null)) {
      payload.history = [...(payload.history ?? []), ...items];
    }
  }
  return payload.history || payload.watchlist || payload.ratings ? { source: 'trakt', payload } : null;
}

/**
 * One item as Trakt and Simkl both describe it. They are near-identical by
 * design — Simkl copied Trakt's conventions — so one shape reads both, and the
 * fields nobody guarantees are all optional.
 */
type ForeignIds = { tvdb?: number | string; tmdb?: number | string; imdb?: string };

type ForeignTitle = { title?: string; year?: number | string; ids?: ForeignIds };

type ForeignItem = {
  watched_at?: string;
  last_watched_at?: string;
  listed_at?: string;
  rated_at?: string;
  rating?: number;
  user_rating?: number;
  type?: string;
  episode?: { season?: number; number?: number };
  show?: ForeignTitle;
  movie?: ForeignTitle;
} & ForeignTitle;

const idText = (v: number | string | undefined): string => (v == null ? '' : String(v));

/**
 * TRAKT and SIMKL, which are the same mapping because they are the same shape.
 *
 * SHOWS ARRIVE KEYED BY TheTVDB ID, which is what this app's `shows` table uses
 * as its primary key — so a show imported here lands on exactly the row a TV
 * Time import would have created, and somebody who has both does not end up
 * with two of everything. A show with no TheTVDB id is dropped rather than
 * matched by name: name matching is the bug that made search offer "ADD SHOW"
 * for shows already tracked, and it is not worth repeating on the way in.
 *
 * NOT IMPORTED, and it should be said rather than discovered: episode ratings
 * and show ratings. This app rates EPISODES and both services mostly rate
 * SHOWS, and spreading one show score across forty episodes would invent forty
 * opinions nobody expressed.
 */
export function traktRows(payload: {
  history?: readonly ForeignItem[];
  watchlist?: readonly ForeignItem[];
  ratings?: readonly ForeignItem[];
}): ForeignRows {
  const rows: ForeignRows = { showRows: [], episodeRows: [], movieRows: [], movieRatings: [] };
  const shows = new Map<string, string>();

  for (const item of payload.history ?? []) {
    const at = item.watched_at ?? item.last_watched_at ?? '';
    const movie = item.movie ?? (item.type === 'movie' ? item : null);
    const show = item.show;

    if (item.episode && show) {
      const tvdb = idText(show.ids?.tvdb);
      if (!tvdb) continue;
      if (show.title) shows.set(tvdb, show.title);
      rows.episodeRows.push({
        s_id: tvdb,
        season_number: String(item.episode.season ?? ''),
        episode_number: String(item.episode.number ?? ''),
        created_at: at,
        series_name: show.title ?? '',
      });
      continue;
    }

    if (movie?.title) {
      rows.movieRows.push({
        type: 'watch',
        entity_type: 'movie',
        movie_name: movie.title,
        movie_year: idText(movie.year),
        created_at: at,
      });
    }
  }

  for (const item of payload.watchlist ?? []) {
    const movie = item.movie ?? (item.type === 'movie' ? item : null);
    if (!movie?.title) continue;
    rows.movieRows.push({
      type: 'towatch',
      entity_type: 'movie',
      movie_name: movie.title,
      movie_year: idText(movie.year),
      created_at: item.listed_at ?? '',
    });
  }

  for (const item of payload.ratings ?? []) {
    const movie = item.movie ?? (item.type === 'movie' ? item : null);
    const score = item.rating ?? item.user_rating;
    if (!movie?.title || score == null) continue;
    const ten = ratingFromTen(score);
    if (ten != null) rows.movieRatings.push({ name: movie.title, ten });
  }

  for (const [tvdbId, name] of shows) {
    rows.showRows.push({
      tv_show_id: tvdbId,
      tv_show_name: name,
      is_followed: '1',
      is_favorited: '0',
      archived: '0',
    });
  }

  return rows;
}

/**
 * SIMKL's file export, which nests episodes under seasons instead of listing
 * each watch — so it is flattened into the same rows before `traktRows` sees
 * the movies and ratings.
 *
 * A NESTED EPISODE HAS NO DATE OF ITS OWN in some exports, only the show's
 * `last_watched_at`. That is carried through rather than dropped, and it is
 * worth knowing what it means: a show watched over two years arrives with every
 * episode stamped on the last day. Wrong, but present — and the alternative is
 * a library with no history at all, which is worse for an app whose whole
 * argument is that it keeps the dates.
 */
export function simklRows(json: unknown): ForeignRows {
  type SimklSeason = { number?: number; episodes?: { number?: number; watched_at?: string }[] };
  type SimklEntry = ForeignItem & {
    status?: string;
    added_to_watchlist_at?: string;
    seasons?: SimklSeason[];
    /** Simkl's memo: `{ text, is_private }`, or `{}` when none is set. */
    memo?: { text?: string };
  };
  const doc = (json ?? {}) as { shows?: SimklEntry[]; anime?: SimklEntry[]; movies?: SimklEntry[] };
  const history: ForeignItem[] = [];
  const ratings: ForeignItem[] = [];
  const watchlist: ForeignItem[] = [];
  /** Shows with nothing watched yet (Simkl's "plan to watch"): followed, no episodes. */
  const followOnly = new Map<string, string>();
  /** Shows the user dropped on Simkl: they arrive archived, as TV Time's "stopped". */
  const dropped = new Set<string>();
  const planned: string[] = [];
  const onHold: string[] = [];
  const notes: NonNullable<ForeignRows['notes']> = { shows: [], movies: [] };
  const memoText = (e: SimklEntry) => (typeof e.memo?.text === 'string' ? e.memo.text.trim() : '');

  // THE REAL FILE NESTS: `{ status, seasons, show: { title, ids } }`. The flat
  // `{ title, ids, seasons }` the first version assumed is still read, for any
  // older or hand-made file.
  const titleOf = (e: SimklEntry, key: 'show' | 'movie'): ForeignTitle => e[key] ?? { title: e.title, year: e.year, ids: e.ids };

  // ANIME FILMS ARE FILMS. Simkl lists them under anime with `anime_type:
  // "movie"`, and their tvdb id is a TheTVDB FILM id: read as a show it named a
  // poster-less "show" (Spirited Away, Totoro) and could collide with a real
  // series holding the same number.
  const anime = doc.anime ?? [];
  const animeFilms = anime.filter((e) => (e as { anime_type?: string }).anime_type === 'movie');
  const animeShows = anime.filter((e) => (e as { anime_type?: string }).anime_type !== 'movie');
  const movieTmdb: NonNullable<ForeignRows['movieTmdb']> = [];

  // The rest of the anime list is, on TheTVDB, just more shows.
  for (const entry of [...(doc.shows ?? []), ...animeShows]) {
    const show = titleOf(entry, 'show');
    let episodes = 0;
    for (const season of entry.seasons ?? []) {
      for (const ep of season.episodes ?? []) {
        episodes += 1;
        history.push({
          watched_at: ep.watched_at ?? entry.last_watched_at ?? '',
          show: { title: show.title, ids: show.ids },
          episode: { season: season.number, number: ep.number },
        });
      }
    }
    const tvdb = idText(show.ids?.tvdb);
    if (episodes === 0 && tvdb && show.title) followOnly.set(tvdb, show.title);
    if (tvdb && entry.status === 'dropped') dropped.add(tvdb);
    // Simkl's custom lists are PRO-only and not in the backup; these two
    // statuses are the "lists" a free user has, and a show has nowhere else to keep them.
    if (tvdb && entry.status === 'plantowatch') planned.push(`map[id:${tvdb} type:series]`);
    if (tvdb && entry.status === 'hold') onHold.push(`map[id:${tvdb} type:series]`);
    const memo = memoText(entry);
    if (tvdb && memo) notes.shows.push({ showId: Number(tvdb), season: -1, episode: -1, text: memo });
  }

  // Two films, one title (Footloose 1984 and 2011): `movies` is keyed by name.
  const filmTitles = new Map<string, number>();
  for (const entry of [...(doc.movies ?? []), ...animeFilms]) {
    const title = (entry.movie ?? titleOf(entry, 'show')).title ?? '';
    filmTitles.set(title, (filmTitles.get(title) ?? 0) + 1);
  }

  for (const entry of [...(doc.movies ?? []), ...animeFilms]) {
    const source = entry.movie ?? titleOf(entry, 'show');
    const clash = (filmTitles.get(source.title ?? '') ?? 0) > 1 && source.year;
    const m = clash ? { ...source, title: `${source.title} (${source.year})` } : source;
    const tmdb = Number(m.ids?.tmdb);
    if (m.title && Number.isFinite(tmdb) && tmdb > 0) movieTmdb.push({ name: m.title, tmdbId: tmdb });
    // `plantowatch` is Simkl's watchlist; anything else with a date is a watch.
    const item: ForeignItem = { movie: { title: m.title, year: m.year, ids: m.ids }, type: 'movie' };
    if (entry.status === 'plantowatch') watchlist.push({ ...item, listed_at: entry.added_to_watchlist_at ?? entry.watched_at ?? '' });
    else history.push({ ...item, watched_at: entry.watched_at ?? entry.last_watched_at ?? '' });
    if (entry.user_rating != null) ratings.push({ ...item, rating: entry.user_rating });
    const memo = memoText(entry);
    if (m.title && memo) notes.movies.push({ movie: m.title, text: memo });
  }

  const rows = traktRows({ history, watchlist, ratings });
  for (const r of rows.showRows) if (dropped.has(r.tv_show_id)) r.archived = '1';
  const have = new Set(rows.showRows.map((r) => r.tv_show_id));
  for (const [tvdb, name] of followOnly) {
    if (!have.has(tvdb)) rows.showRows.push({ tv_show_id: tvdb, tv_show_name: name, is_followed: '1', is_favorited: '0', archived: dropped.has(tvdb) ? '1' : '0' });
  }
  if (notes.shows.length || notes.movies.length) rows.notes = notes;
  if (movieTmdb.length) rows.movieTmdb = movieTmdb;
  rows.listRows = ([['Plan to Watch', planned], ['On Hold', onHold]] as const)
    .filter(([, objects]) => objects.length)
    .map(([name, objects]) => ({ type: 'list', s_key: '', name, objects: `[${objects.join(' ')}]`, created_at: '' }));
  return rows;
}

/**
 * SERIALIZD — the "Letterboxd for TV" that TV Time's refugees were pointed at
 * most, free and built on TMDB. Asked for on 5 Oct 2026 (CHANGELOG 2.0.0,
 * item 11).
 *
 * THERE IS NO EXPORT, and that has to be said before anything else. As of
 * August 2026 Serializd has no export button and no public API, and the
 * developer says one is planned (achriom.com/blog/import-data-into-serializd;
 * docs.simkl.org, "Simkl vs Serializd"). The one tool that moves data OUT —
 * github.com/mwsmws22/serializd_to_trakt — logs in with the user's password,
 * reads the site's private API and writes Trakt ids only, which this app
 * cannot place.
 *
 * SO THIS READS SERIALIZD'S OWN VOCABULARY, which IS public: it is what that
 * script reads off the API, field for field (10 Oct 2026):
 *   - `/api/user_information?shouldGetUserContext=true` answers
 *     `{ context: { watched, currentlyWatching, droppedShows, pausedShows,
 *     watchlist } }`, each a list of season records with `showId` and
 *     `dateAdded`;
 *   - `/api/show/{showId}` names the show and its `seasons`, each with a
 *     `seasonNumber`;
 *   - a season's page carries `episodeLogs`, each `{ episodeNumber, dateAdded }`;
 *   - the script's own flattened record is `{ showId, showName, seasonNumber,
 *     episodeNumber, dateAdded }`.
 * `showId` IS THE TMDB ID: the script finds the show on Trakt with
 * `/search/tmdb/{showId}`. Whatever file eventually reaches a phone — the
 * promised export, a saved API reply, a data request answered by the
 * developer — is a dump of these same objects, so the reader walks ANY
 * nesting and collects every record it recognises rather than betting on one
 * file layout nobody has seen.
 *
 * ASSUMPTIONS, each marked where it is made, all waiting on a real file:
 *   1. a record is an object with `showId` (or `tmdbId`) that carries a
 *      `dateAdded` or sits in one of the five lists, or an `episodeNumber`
 *      under such a show — anything less is somebody else's JSON (OpenTV's
 *      own backup sidecar has `showId` on its rating rows, and must not read
 *      as Serializd);
 *   2. `rating` is stars out of five, with halves — the site rates episodes
 *      on a half-star scale — unless any rating in the file exceeds 5, which
 *      means the file counts to ten;
 *   3. review text sits in `review` or `reviewText`;
 *   4. a season record with no `episodeLogs` is a followed show and nothing
 *      more. Whether the export carries a season's episodes inline is the
 *      first thing a real file will settle.
 *
 * TMDB ID IN, TheTVDB ID OUT. This app keys shows by TheTVDB id, so every
 * Serializd show needs one answer before its rows mean anything — and that
 * answer needs the network, which nothing in this file touches. So it is two
 * pure halves around one networked step: `serializdRecords` flattens the
 * file, the importer resolves the distinct `showId`s, and `serializdRows`
 * maps the records through that link. A show the link cannot place is
 * dropped rather than matched by name, for the reason `traktRows` gives.
 */
export type SerializdRecord = {
  /** The show's TMDB id. */
  showId: number;
  /** As the file names it; '' when it does not (a context dump names nothing). */
  showName: string;
  season: number | null;
  episode: number | null;
  /** `dateAdded`, ISO as Serializd writes it; '' when absent. */
  at: string;
  rating: number | null;
  review: string;
  /** Which of the five account lists the record sat in, if any. */
  list: string | null;
};

const SERIALIZD_LISTS = new Set(['watched', 'currentlyWatching', 'droppedShows', 'pausedShows', 'watchlist']);

/** A number, whether the file wrote it as one or as digits in a string. */
const numOf = (v: unknown): number | null => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'string' && /^\s*\d+(\.\d+)?\s*$/.test(v)) return Number(v);
  return null;
};

const strOf = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');

/** What an object inherits from the objects above it. */
type SerializdCtx = { showId: number | null; showName: string; season: number | null; list: string | null };

function walkSerializd(v: unknown, ctx: SerializdCtx, out: SerializdRecord[]): void {
  if (Array.isArray(v)) {
    for (const x of v) walkSerializd(x, ctx, out);
    return;
  }
  if (!isObject(v)) return;
  const own = numOf(v.showId ?? v.tmdbId ?? v.tmdb_id);
  const showId = own ?? ctx.showId;
  // `showName` only: a season record's `name` is the SEASON's ("Season 14").
  const showName = strOf(v.showName) || ctx.showName;
  const season = numOf(v.seasonNumber) ?? ctx.season;
  const episode = numOf(v.episodeNumber);
  const at = strOf(v.dateAdded);
  // ASSUMPTION 1: what counts as a record.
  const isRecord = showId != null && showId > 0 && (episode != null || (own != null && (at !== '' || ctx.list != null)));
  if (isRecord) {
    // ASSUMPTION 3: where a review's text lives.
    out.push({ showId, showName, season, episode, at, rating: numOf(v.rating), review: strOf(v.review ?? v.reviewText), list: ctx.list });
  }
  const next: SerializdCtx = { showId, showName, season, list: ctx.list };
  for (const [k, x] of Object.entries(v)) {
    if (x == null || typeof x !== 'object') continue;
    walkSerializd(x, SERIALIZD_LISTS.has(k) ? { ...next, list: k } : next, out);
  }
}

/** Every Serializd record in a file, whatever it is nested in. Empty means
 *  the file is not Serializd's — which is how `classifyForeignJson` knows. */
export function serializdRecords(json: unknown): SerializdRecord[] {
  const out: SerializdRecord[] = [];
  walkSerializd(json, { showId: null, showName: '', season: null, list: null }, out);
  return out;
}
