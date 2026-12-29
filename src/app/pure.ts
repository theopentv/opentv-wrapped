// From the OpenTV app (src/pure.ts): only what this page uses. https://github.com/mahmoodbashar08/opentv
export { disambiguatedMovieName, parseCsv } from './tvtime-export';

export function isSimklCsv(head: string): boolean {
  return /^\uFEFF?\s*"?SIMKL_ID"?\s*,/i.test(head);
}

export const EMOTION_NAMES = [
  'shocked',
  'frustrated',
  'sad',
  'reflective',
  'touched',
  'amused',
  'scared',
  'bored',
  'understood',
  'thrilled',
  'confused',
  'tense',
] as const;

export type BingeReport = {
  /** most episodes watched on any one calendar day */
  biggestDay: number;
  /** which day that was, '' when there is nothing to report */
  biggestDayDate: string;
  /** longest run of calendar days with at least one episode on each */
  longestStreak: number;
  /** days with at least one episode */
  activeDays: number;
  /** episodes ÷ active days, one decimal */
  perActiveDay: number;
};

/**
 * Binge shape from watch DATES ('YYYY-MM-DD', one entry per episode, repeats
 * included). Dates rather than timestamps on purpose: most imported watches
 * carry no clock time at all, and a "biggest day" is a calendar question.
 */
export function bingeReport(days: readonly string[]): BingeReport {
  const perDay = new Map<string, number>();
  for (const d of days) {
    const key = d.slice(0, 10);
    if (key.length < 10) continue;
    perDay.set(key, (perDay.get(key) ?? 0) + 1);
  }
  if (perDay.size === 0) {
    return { biggestDay: 0, biggestDayDate: '', longestStreak: 0, activeDays: 0, perActiveDay: 0 };
  }
  let biggestDay = 0;
  let biggestDayDate = '';
  let total = 0;
  for (const [day, n] of perDay) {
    total += n;
    // ties go to the earlier date, so the number stops moving between renders
    if (n > biggestDay || (n === biggestDay && day < biggestDayDate)) {
      biggestDay = n;
      biggestDayDate = day;
    }
  }
  const sorted = [...perDay.keys()].sort();
  let longestStreak = 1;
  let run = 1;
  for (let i = 1; i < sorted.length; i++) {
    const gap = Date.parse(`${sorted[i]}T00:00:00Z`) - Date.parse(`${sorted[i - 1]}T00:00:00Z`);
    run = gap === 864e5 ? run + 1 : 1;
    if (run > longestStreak) longestStreak = run;
  }
  return {
    biggestDay,
    biggestDayDate,
    longestStreak,
    activeDays: perDay.size,
    perActiveDay: Math.round((total / perDay.size) * 10) / 10,
  };
}

/** The counted shape of a period — whatever produced it. */
export type WrappedShape = {
  episodes: number;
  films: number;
  minutes: number;
  topShows: readonly { name: string; minutes: number; episodes: number }[];
  topGenres: readonly { name: string; minutes: number }[];
  biggestDay: { date: string; count: number };
  longestStreak: number;
  activeDays: number;
  posters: readonly string[];
  /** Shows met for the first time in this period. */
  newShows: number;
  /** Shows that were already under way when it started. */
  continuedShows: number;
  /** Mean stars given, 1–5, or null if nothing was rated. */
  averageRating: number | null;
  /** How many things that mean is made of. */
  ratedCount: number;
};

export type WatchingType = 'binger' | 'loyalist' | 'explorer' | 'regular' | 'comfort' | 'filmPurist' | 'doubleFeature' | 'nightOwl';

/**
 * The watching type — one word for how a period was watched, from the numbers
 * the period already has. NOTHING IS FABRICATED: every branch reads a real
 * figure, and the order is the order of how loudly each habit speaks.
 *
 * BINGER first, because a seven-episode evening is the most distinctive thing
 * a month can contain and it overrides everything else. COMFORT next: half the
 * month inside one show is a stronger statement than "mostly returning".
 * REGULAR needs presence on most days AND a real streak — either alone is an
 * ordinary month. Then the split everybody has: more new shows than returning
 * ones is an EXPLORER, otherwise a LOYALIST. The loyalist is the default on
 * purpose — it is the gentlest thing to be told about a month.
 */
export function watchingType(
  d: Pick<WrappedShape, 'episodes' | 'newShows' | 'continuedShows' | 'longestStreak' | 'activeDays' | 'biggestDay' | 'topShows'> &
    Partial<{ films: number; lateShare: number; maxFilmsInDay: number }>,
  totalDays: number,
): WatchingType {
  const films = d.films ?? 0;
  const perActive = d.activeDays > 0 ? d.episodes / d.activeDays : 0;
  if (d.biggestDay.count >= 6 || perActive >= 4) return 'binger';
  // THE FILM TYPES. Every branch below them reads shows, so a month of films
  // fell through all of them to "loyalist" — "0 shows you stayed with".
  if (films >= 2 && (d.maxFilmsInDay ?? 0) >= 2) return 'doubleFeature';
  if (d.episodes + films >= 4 && (d.lateShare ?? 0) >= 0.5) return 'nightOwl';
  if (d.episodes === 0 && films > 0) return 'filmPurist';
  const top = d.topShows[0]?.episodes ?? 0;
  if (d.episodes >= 6 && top >= d.episodes * 0.5) return 'comfort';
  if (totalDays > 0 && d.activeDays / totalDays >= 0.6 && d.longestStreak >= 5) return 'regular';
  if (d.newShows > d.continuedShows) return 'explorer';
  return 'loyalist';
}
