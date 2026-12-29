// From the OpenTV app (packages/tvtime-export/src/archive.ts): only what this page uses. https://github.com/mahmoodbashar08/opentv
import { parseCsv } from './tvtime-csv';
import { strFromU8 } from 'fflate';

/** An unzipped export: path inside the ZIP → raw bytes. */
export type ExportFiles = Record<string, Uint8Array>;

export type Row = Record<string, string>;

/**
 * Three ways to find a CSV in the export, because the files are not where one
 * rule would put them.
 *
 * - `csv(suffix)` — the first file whose path ENDS with the name. The export
 *   nests its files in a folder named after the account, so a bare name never
 *   matches the full path.
 * - `csvLoose(part)` — the EXACT basename first, then any CSV whose path merely
 *   contains it. Exact first matters: "episode_comment" must never pick up
 *   `episode_comment_like.csv`, which is likes you gave, not comments. The
 *   loose fallback is for files a user (or their unzip tool) renamed.
 * - `communityCsv(must, mustNot)` — for the unofficial browser-extension
 *   export, whose names carry a date suffix (`tvtime-series-2026-07-02.csv`).
 *   `mustNot` keeps `tvtime-series` from also matching `tvtime-series-episodes`.
 *
 * All three skip macOS's `__MACOSX` resource forks, which sit next to every
 * file in a ZIP made on a Mac and parse as garbage. A missing file is `[]`,
 * never an error: every export generation is missing something.
 */
export function exportReader(files: ExportFiles) {
  const csv = (suffix: string): Row[] => {
    const lo = suffix.toLowerCase();
    const key = Object.keys(files).find((k) => k.toLowerCase().endsWith(lo) && !k.includes('__MACOSX'));
    return key ? parseCsv(strFromU8(files[key])) : [];
  };
  const csvLoose = (part: string): Row[] => {
    const lo = part.toLowerCase();
    const keys = Object.keys(files).filter((k) => k.toLowerCase().endsWith('.csv') && !k.includes('__MACOSX'));
    const key =
      keys.find((k) => { const kl = k.toLowerCase(); return kl === `${lo}.csv` || kl.endsWith(`/${lo}.csv`); }) ??
      keys.find((k) => k.toLowerCase().includes(lo));
    return key ? parseCsv(strFromU8(files[key])) : [];
  };
  const communityCsv = (must: string, mustNot?: string): Row[] => {
    const key = Object.keys(files).find((k) => {
      if (k.includes('__MACOSX') || !k.toLowerCase().endsWith('.csv')) return false;
      const base = (k.split('/').pop() ?? '').toLowerCase();
      return base.includes(must) && (!mustNot || !base.includes(mustNot));
    });
    return key ? parseCsv(strFromU8(files[key])) : [];
  };
  return { csv, csvLoose, communityCsv };
}

export type ExportReader = ReturnType<typeof exportReader>;
