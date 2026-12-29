// From the OpenTV app (src/star-rating.ts): only what this page uses. https://github.com/mahmoodbashar08/opentv

export const RATING_MAX = 10;

/** A score already out of ten (Trakt, IMDb, Letterboxd's `rating10`, a sync op, a stored row) — or null. */
export function ratingFromTen(score: unknown): number | null {
  if (typeof score !== 'number' || !Number.isFinite(score)) return null;
  const v = Math.round(score);
  return v >= 1 && v <= RATING_MAX ? v : null;
}

/**
 * Stars out of five, halves allowed (Letterboxd's `rating`, an old whole-star
 * row, a TV Time vote) — out of ten, or null. Below half a star is not a rating; above five is
 * clamped, as the importers always did.
 */
export function ratingFromStars(stars: unknown): number | null {
  if (typeof stars !== 'number' || !Number.isFinite(stars) || stars < 0.5) return null;
  return Math.min(RATING_MAX, Math.round(stars * 2));
}
