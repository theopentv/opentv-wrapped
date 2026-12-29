/** A file somebody exported → the rows the app itself reads. The parsers are the app's own. */
import { strFromU8, unzipSync } from 'fflate';
import { classifyForeignJson, detectForeignSource, isLetterboxdImportCsv, letterboxdImportRows, letterboxdRows, simklRows, traktRows, type ForeignRows } from './app/foreign-import';
import { isSimklCsv, parseCsv } from './app/pure';

export type Source = 'trakt' | 'simkl' | 'letterboxd';
/** What went wrong, as a key the page has a sentence for. */
export class Unreadable extends Error {}

const MAX = 300 * 1024 * 1024; // unpacked; a zip bomb stops here instead of taking the tab with it

export function readExport(name: string, bytes: Uint8Array): { source: Source; rows: ForeignRows } {
  let files: Record<string, Uint8Array> = {};
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
    let total = 0;
    try {
      files = unzipSync(bytes, { filter: (f) => /\.(csv|json)$/i.test(f.name) && !f.name.includes('__MACOSX') && (total += f.originalSize) < MAX });
    } catch {
      throw new Unreadable('broken');
    }
  } else files = { [name]: bytes };

  const jsons: unknown[] = [];
  const csvs: Record<string, Record<string, string>[]> = {};
  for (const [k, b] of Object.entries(files)) {
    if (/\.json$/i.test(k)) {
      try { jsons.push(JSON.parse(strFromU8(b))); } catch { /* one bad file does not refuse the rest */ }
    } else if (/\.csv$/i.test(k)) {
      const text = strFromU8(b);
      if (isSimklCsv(text.slice(0, 64))) throw new Unreadable('simklCsv');
      if (/tracking-prod-records/i.test(k)) throw new Unreadable('tvtime');
      // Letterboxd's ZIP also has a deleted/diary.csv and a likes/ folder: what somebody took back is not their year
      if (/(^|\/)(deleted|orphaned|likes|lists)\//i.test(k)) continue;
      csvs[k.split('/').pop()!] = parseCsv(text);
    }
  }
  const has = (r: ForeignRows) => r.episodeRows.length + r.movieRows.length > 0;
  if (jsons.length) {
    const found = classifyForeignJson(jsons);
    if (found?.source === 'trakt') { const rows = traktRows(found.payload); if (has(rows)) return { source: 'trakt', rows }; }
    if (found?.source === 'simkl') { const rows = simklRows(found.json); if (has(rows)) return { source: 'simkl', rows }; }
  }
  const names = Object.keys(csvs);
  if (names.length) {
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
