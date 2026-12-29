// POST /api/wrapped: the poster, length and genres of ONE title. Body: {"tv":371980,"name":"Severance"} (a TheTVDB id), {"tmdb":95396} or {"film":"Sinners","year":"2025"}.
// Keeps nothing: no database, no cache, no log line. The title comes in the body, not the address, so an access log can't hold it either.
// Needs TMDB_TOKEN (a TMDB "API Read Access Token").
export async function onRequestPost({ request, env }) {
  let q;
  try { q = JSON.parse((await request.text()).slice(0, 2000)); } catch { q = null; }
  const tmdb = q?.tmdb, tv = tmdb ?? q?.tv, name = typeof q?.name === 'string' ? q.name.trim().slice(0, 200) : '', film = typeof q?.film === 'string' ? q.film.trim() : '', year = q?.year ?? '';
  if (!(tv != null ? /^\d{1,9}$/.test(tv) : film && film.length <= 200 && /^(\d{4})?$/.test(year))) return json({ error: 'bad_request' }, 400);
  const get = async (path) => {
    const r = await fetch(`https://api.themoviedb.org/3/${path}`, { headers: { Authorization: `Bearer ${env.TMDB_TOKEN}` } });
    if (r.status === 404) return null;
    if (!r.ok) throw new Error();
    return r.json();
  };
  try {
    let id;
    if (tmdb != null) id = tmdb;
    else if (tv != null) {
      id = (await get(`find/${tv}?external_source=tvdb_id`))?.tv_results?.[0]?.id;
      // an id TMDB doesn't know: the show of exactly that name, or none
      if (!id && name) id = (await get(`search/tv?query=${encodeURIComponent(name)}`))?.results?.find((h) => [h.name, h.original_name].some((t) => t?.toLowerCase() === name.toLowerCase()))?.id;
    }
    else {
      const find = async (y) => (await get(`search/movie?query=${encodeURIComponent(film)}${y ? `&year=${y}` : ''}`))?.results ?? [];
      let hits = await find(year);
      if (!hits.length && year) hits = await find('');
      const same = hits.find((h) => [h.title, h.original_title].some((t) => t?.toLowerCase() === film.toLowerCase()));
      id = (same ?? hits[0])?.id;
    }
    if (!id) return json({ poster: null, runtime: null, genres: [] });
    if (tv == null) { const d = await get(`movie/${id}`); return json({ poster: d?.poster_path ?? null, runtime: d?.runtime || null, genres: (d?.genres ?? []).map((g) => g.name) }); }
    // a show's seasons come in the same answer: an episode counts at its own season's average length
    const d = await get(`tv/${id}?append_to_response=${Array.from({ length: 20 }, (_, i) => `season/${i + 1}`).join(',')}`);
    const mean = (v) => (v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null), seasons = {}, all = [];
    for (let n = 1; n <= 20; n++) {
      const long = (d?.[`season/${n}`]?.episodes ?? []).map((e) => e.runtime).filter(Boolean);
      if (long.length) { seasons[n] = mean(long); all.push(...long); }
    }
    return json({ poster: d?.poster_path ?? null, runtime: mean(all) || d?.episode_run_time?.[0] || null, seasons, name: d?.name, genres: (d?.genres ?? []).map((g) => g.name) });
  } catch {
    return json({ error: 'unavailable' }, 503);
  }
}
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
