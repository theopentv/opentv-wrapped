/** The page's words, in the language of the page (words/*.json, put into it by build.mjs). */
import type { WatchingType } from './app/pure';
type Forms = Partial<Record<Intl.LDMLPluralRule, string>>;
type Words = {
  lang: string;
  js: Record<'broken' | 'simklCsv' | 'unknown' | 'empty' | 'finding' | 'reading' | 'year' | 'closed' | 'want' | 'inApp' | 'see' | 'seeThem' | 'seeIt' | 'isExample' | 'noPosters' | 'saved' | 'savedAll' | 'exampleFailed', string> & { years: Forms };
  card: Record<'brand' | 'before' | 'both' | 'tv' | 'film' | 'topShow' | 'topShows' | 'topFilm' | 'topFilms' | 'make' | 'min' | 'no' | 'genre' | 'genreShare' | 'daysBefore' | 'type', string>
    & Record<'hours' | 'episodes' | 'films' | 'topN' | 'topFilmsN' | 'daysAfter' | 'run' | 'watched', Forms> & { types: Record<WatchingType, string>; genres: Record<string, string> };
};
export const W: Words = JSON.parse(document.getElementById('words')!.textContent!);
export const RTL = document.documentElement.dir === 'rtl';
export const TAG = W.lang === 'ar' ? 'ar-u-nu-latn' : W.lang === 'en' ? 'en-US' : W.lang;
const rules = new Intl.PluralRules(TAG);
export const num = (n: number) => n.toLocaleString(TAG);
export const put = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k: string) => String(v[k] ?? ''));
/** The form of a counted word this language wants, with the number in it. */
export const many = (f: Forms, n: number) => put(f[rules.select(n)] ?? f.other!, { n: num(n) });
/** TMDB names genres in English; the app has a word for each. */
export const genreName = (g: string) => W.card.genres[g.toLowerCase().replace(/[^a-z]/g, '')] ?? g;
