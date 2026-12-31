/** The cards, drawn on a 1080×1920 canvas: what is on the screen IS the picture that is saved. Colours and shapes are the app's year deck. */
import type { WatchingType } from './app/pure';
import type { Recap } from './stats';
import { genreName, many, num, put, RTL, TAG, W as WORDS } from './words';
import ICON from '../assets/icon.png';

export const W = 1080, H = 1920;
const Y = '#FFD400', CREAM = '#FFF1D6', INK = '#111111', PINK = '#FF4FA3', BLUE = '#1F3DFF', DEEP = '#3A0CA3', ORANGE = '#FF7A1A', MINT = '#7DF5C4', VIOLET = '#7B2CFF', RED = '#E4392B';
const FACE = '-apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI Black", "Segoe UI", Roboto, "Helvetica Neue", "Noto Sans", Arial, sans-serif';
const T = WORDS.card, up = (t: string) => t.toLocaleUpperCase(TAG);
/** Arabic letters join, so they are never pulled together. */
const TIGHT = RTL ? 0 : 1;
const typeLines = (t: WatchingType) => up(T.types[t]).split('\n');
const typeName = (t: WatchingType) => T.types[t].replace(/([-’])\n/, '$1').replace('\n', ' ');
const TINTS = ['#12456E', '#8A1F74', '#4A1D55', '#D2602F', '#3C0C63', '#17A398', '#3147B8', '#1F6F63'];

export type Card = { id: string; alt: string; canvas: HTMLCanvasElement };
type C = CanvasRenderingContext2D;
type Pics = Map<string, HTMLImageElement>;

const image = (src: string) => new Promise<HTMLImageElement | null>((ok) => {
  const i = new Image();
  i.crossOrigin = 'anonymous'; i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src;
});

/** An Arabic card is the same card in a mirror (see `card`), and what may not be mirrored, words and pictures, is turned back here. */
function plain(c: C, x: number, y: number, draw: () => void) { c.save(); c.translate(x, y); if (RTL) c.scale(-1, 1); draw(); c.restore(); }
const picture = (c: C, i: HTMLImageElement, x: number, y: number, w: number, h: number) => plain(c, x + w / 2, y + h / 2, () => c.drawImage(i, -w / 2, -h / 2, w, h));

/** Text on one line, shrunk until it fits; returns where it ends. */
function text(c: C, s: string, x: number, y: number, size: number, fill: string, max = W - x - 80, align: CanvasTextAlign = 'left', weight = 900) {
  const set = (z: number) => { c.font = `${weight} ${z}px ${FACE}`; if ('letterSpacing' in c) c.letterSpacing = `${-0.035 * z * TIGHT}px`; };
  set(size);
  while (size > 26 && c.measureText(s).width > max) set((size -= 2));
  let t = s;
  while (t.length > 1 && c.measureText(t).width > max) t = t.slice(0, -2).trimEnd() + '…';
  c.textAlign = RTL ? ({ left: 'right', right: 'left' } as Record<string, CanvasTextAlign>)[align] ?? align : align;
  c.textBaseline = 'alphabetic'; c.fillStyle = fill;
  plain(c, x, y, () => c.fillText(t, 0, 0));
  return { size, w: c.measureText(t).width };
}
/** At most two lines, broken between words. */
function two(s: string, fits: (t: string) => boolean): string[] {
  if (fits(s)) return [s];
  const w = s.split(' ');
  for (let i = w.length - 1; i > 0; i--) if (fits(w.slice(0, i).join(' '))) return [w.slice(0, i).join(' '), w.slice(i).join(' ')];
  return [s];
}
const box = (c: C, x: number, y: number, w: number, h: number, r: number, fill: string) => { c.beginPath(); c.roundRect(x, y, w, h, r); c.fillStyle = fill; c.fill(); };
const at = (c: C, x: number, y: number, deg: number, draw: () => void) => { c.save(); c.translate(x, y); c.rotate((deg * Math.PI) / 180); draw(); c.restore(); };
const disc = (c: C, x: number, y: number, r: number, fill: string) => { c.beginPath(); c.arc(x, y, r, 0, 7); c.fillStyle = fill; c.fill(); };
function rays(c: C, x: number, y: number, n: number, fill: string) {
  c.fillStyle = fill;
  for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; c.beginPath(); c.moveTo(x, y); c.arc(x, y, 2600, a, a + Math.PI / n); c.fill(); }
}
function poster(c: C, pics: Pics, src: string | null, name: string, x: number, y: number, w: number, tint = 0) {
  const h = w * 1.5, i = src ? pics.get(src) : null;
  c.save();
  c.shadowColor = 'rgba(0,0,0,.35)'; c.shadowBlur = w * 0.12; c.shadowOffsetY = w * 0.06;
  box(c, x, y, w, h, w * 0.07, TINTS[tint % TINTS.length]!);
  c.shadowColor = 'transparent';
  c.beginPath(); c.roundRect(x, y, w, h, w * 0.07); c.clip();
  if (i) picture(c, i, x, y, w, h);
  else two(name, (t) => { c.font = `900 ${w * 0.13}px ${FACE}`; return c.measureText(t).width < w * 0.84; }).forEach((l, k, all) => text(c, l, x + w * 0.08, y + h - w * 0.1 - (all.length - 1 - k) * w * 0.15, w * 0.13, '#fff', w * 0.84));
  c.restore();
}
function star(c: C, x: number, y: number, r: number, part: number, on: string, off: string) {
  const path = () => { c.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, q = i % 2 ? r * 0.45 : r; c.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } c.closePath(); };
  path(); c.fillStyle = off; c.fill();
  if (part > 0) { c.save(); c.beginPath(); c.rect(x - r, y - r, 2 * r * part, 2 * r); c.clip(); path(); c.fillStyle = on; c.fill(); c.restore(); }
}
const hours = (m: number) => { const h = Math.round(m / 60); return h >= 1 ? many(T.hours, h) : put(T.min, { n: num(Math.round(m)) }); };

export async function drawCards(r: Recap): Promise<Card[]> {
  const url = (p: string) => (p.startsWith('/') ? `https://image.tmdb.org/t/p/w342${p}` : p);
  const wanted = [...new Set([...r.posters.slice(0, 14), ...r.topShows.map((s) => s.poster), ...r.topFilms.map((f) => f.poster)].filter((x): x is string => !!x))];
  const got = await Promise.all(wanted.map(async (p) => [p, await image(url(p))] as const));
  const pics: Pics = new Map(got.filter((g): g is readonly [string, HTMLImageElement] => !!g[1]));
  const icon = await image(ICON);
  const cards: Card[] = [];
  const card = (id: string, alt: string, bg: string, ink: string, draw: (c: C) => void) => {
    const canvas = document.createElement('canvas');
    canvas.width = W; canvas.height = H;
    const c = canvas.getContext('2d')!;
    c.fillStyle = bg; c.fillRect(0, 0, W, H);
    if (RTL) { c.direction = 'rtl'; c.translate(W, 0); c.scale(-1, 1); }
    draw(c);
    if (icon) { c.save(); c.beginPath(); c.roundRect(64, 70, 76, 76, 18); c.clip(); picture(c, icon, 64, 70, 76, 76); c.restore(); }
    text(c, T.brand, 160, 121, 36, ink, 400, 'left', 800);
    text(c, 'wrapped.theopentv.com', W - 64, 120, 30, ink, 420, 'right', 700);
    canvas.setAttribute('role', 'img'); canvas.setAttribute('aria-label', alt);
    cards.push({ id, alt, canvas });
  };
  const H0 = Math.round(r.minutes / 60), what = new Intl.ListFormat(TAG, { type: 'conjunction' }).format([r.episodes ? many(T.episodes, r.episodes) : '', r.films ? many(T.films, r.films) : ''].filter(Boolean));

  const mine = r.films ? (r.episodes ? T.both : T.film) : T.tv;

  card('hours', `${r.year}. ${T.before} ${many(T.hours, H0)}. ${what}.`, DEEP, CREAM, (c) => {
    disc(c, 230, 190, 400, PINK);
    c.save(); disc(c, 860, 1900, 560, Y); c.beginPath(); c.arc(860, 1900, 560, 0, 7); c.clip(); rays(c, 860, 1900, 16, '#FFB800'); c.restore();
    text(c, `${r.year}.`, 80, 520, 380, Y);
    text(c, T.before, 88, 690, 96, CREAM);
    text(c, `${many(T.hours, H0)}.`, 80, 880, 200, CREAM);
    text(c, `${what}.`, 88, 985, 56, Y);
    const lane = r.posters.length ? r.posters : [...r.topShows, ...r.topFilms].map(() => '');
    const names = [...r.topShows, ...r.topFilms].map((s) => s.name);
    if (lane.length) for (const row of [0, 1]) at(c, 540, 1270 + row * 330, -8, () => { for (let i = 0; i < 7; i++) { const k = (i + row * 6) % lane.length; poster(c, pics, lane[k] || null, names[k % names.length] ?? '', -790 + i * 226 + row * 90, -150, 204, k); } });
  });

  if (r.topShows.length >= 2) card('shows', `${many(T.topN, r.topShows.length)}: ${r.topShows.map((s) => `${s.name}, ${hours(s.minutes)}`).join('; ')}.`, ORANGE, INK, (c) => {
    text(c, many(T.topN, r.topShows.length), 100, 350, 108, INK);
    let y = 440;
    r.topShows.forEach((s, i) => {
      const h = i ? 230 : 340, on = i === 0;
      at(c, 540, y + h / 2, i % 2 ? 0.6 : -0.8, () => {
        box(c, -430, -h / 2 + 12, 860, h, 40, '#D95F0E'); box(c, -430, -h / 2, 860, h, 40, on ? INK : CREAM);
        text(c, String(i + 1), -330, on ? 75 : 46, on ? 220 : 132, on ? Y : INK, 130, 'center');
        const pw = on ? 200 : 126; poster(c, pics, s.poster, s.name, -246, (-pw * 1.5) / 2, pw, i);
        const x = -246 + pw + 32, max = 430 - x - 36, z = on ? 66 : 48;
        const lines = two(s.name, (t) => { c.font = `900 ${z}px ${FACE}`; return c.measureText(t).width * 0.94 < max; });
        lines.forEach((l, k) => text(c, l, x, (lines.length > 1 ? -z * 0.45 : 4) + k * z, z, on ? Y : INK, max));
        text(c, hours(s.minutes), x, (lines.length > 1 ? z * 0.55 : 4) + 54, on ? 42 : 36, on ? CREAM : '#5B4A3A', max, 'left', 700);
      });
      y += h + 26;
    });
  });

  if (r.topFilms.length >= 2) card('films', `${many(T.topFilmsN, r.topFilms.length)}: ${r.topFilms.map((f) => f.name).join(', ')}.`, MINT, INK, (c) => {
    text(c, many(T.topFilmsN, r.topFilms.length), 100, 350, 108, INK);
    r.topFilms.forEach((f, i) => at(c, 540, 560 + i * 268, i % 2 ? 0.7 : -0.7, () => {
      box(c, -440, -108, 670, 240, 26, '#4FC79A'); box(c, -440, -120, 670, 240, 26, CREAM);
      poster(c, pics, f.poster, f.name, -408, -96, 128, i + 3);
      const lines = two(f.name, (t) => { c.font = `900 48px ${FACE}`; return c.measureText(t).width * 0.94 < 440; }), low = f.stars == null ? 18 : -8;
      lines.forEach((l, k) => text(c, l, -248, (lines.length > 1 ? low - 28 : low) + k * 50, 48, INK, 450));
      if (f.stars != null) for (let k = 0; k < 5; k++) star(c, -228 + k * 48, lines.length > 1 ? 66 : 48, 21, Math.max(0, Math.min(1, f.stars / 2 - k)), RED, '#E6D3B4');
      at(c, 232, 0, 8, () => { box(c, 0, -108, 200, 240, 26, '#4FC79A'); box(c, 0, -120, 200, 240, 26, CREAM); text(c, T.no, 100, -44, 32, INK, 160, 'center', 800); text(c, String(i + 1), 100, 78, 128, INK, 160, 'center'); });
      c.strokeStyle = INK; c.lineWidth = 5; c.setLineDash([10, 10]); c.beginPath(); c.moveTo(226, -112); c.lineTo(226, 60); c.stroke(); c.setLineDash([]);
    }));
    c.fillStyle = INK; for (let i = 0; i < 12; i++) { c.beginPath(); c.moveTo(i * 90, 1840); c.lineTo(i * 90 + 90, 1840); c.lineTo(i * 90 + 45, 1885); c.fill(); }
  });

  if (r.activeDays >= 5) card('days', `${T.daysBefore} ${num(r.activeDays)} ${many(T.daysAfter, r.activeDays)} ${many(T.run, r.longestRun)}.`, BLUE, CREAM, (c) => {
    disc(c, 900, 170, 470, PINK);
    text(c, T.daysBefore, 88, 390, 104, CREAM);
    text(c, num(r.activeDays), 76, 760, 430, Y);
    text(c, many(T.daysAfter, r.activeDays), 88, 930, 180, CREAM);
    if (r.longestRun > 1) at(c, 88, 1120, -2.5, () => { const s = many(T.run, r.longestRun); c.font = `900 54px ${FACE}`; if ('letterSpacing' in c) c.letterSpacing = `${-1.9 * TIGHT}px`; const w = c.measureText(s).width; box(c, 0, -72, w + 64, 106, 24, PINK); text(c, s, 32, 0, 54, CREAM, w + 10); });
    const run = new Set(r.runDays), most = Math.max(...r.perDay.values()), month = new Intl.DateTimeFormat(TAG, { month: 'narrow' });
    for (let m = 0; m < 12; m++) {
      const top = 1236 + m * 45;
      text(c, up(month.format(new Date(2026, m, 1))), 104, top + 28, 26, CREAM, 40, 'center', 800);
      for (let d = 1; d <= new Date(r.year, m + 1, 0).getDate(); d++) {
        const day = `${r.year}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`, n = r.perDay.get(day) ?? 0;
        box(c, 140 + (d - 1) * 27.6, top, 23, 34, 7, n === 0 ? '#3F59FF' : run.has(day) && r.longestRun > 2 ? PINK : most > 2 && n >= 2 ? Y : CREAM);
      }
    }
  });

  const share = r.genre ? put(T.genreShare, { n: (r.genre.share / 100).toLocaleString(TAG, { style: 'percent' }) }) : '';
  card('type', `${r.genre ? `${T.genre} ${genreName(r.genre.name)}. ${share} ` : ''}${T.type} ${typeName(r.type)}.`, VIOLET, CREAM, (c) => {
    const lift = r.genre ? 0 : -330; // no genre known: the ticket takes the middle
    rays(c, 540, 1290 + lift, 16, '#8D47FF');
    if (r.genre) {
      text(c, T.genre, 88, 420, 104, CREAM);
      const z = text(c, `${genreName(r.genre.name)}.`, 96, 624, 210, INK, 860).size; text(c, `${genreName(r.genre.name)}.`, 86, 614, z, CREAM, 870);
      text(c, share, 88, 728, 54, Y);
    }
    text(c, T.type, 88, 990 + lift, 76, CREAM);
    at(c, 540, 1280 + lift, -5, () => {
      box(c, -440, -156, 880, 360, 14, 'rgba(0,0,0,.35)'); box(c, -440, -180, 880, 360, 14, Y);
      c.strokeStyle = INK; c.lineWidth = 6; c.strokeRect(-412, -152, 824, 304);
      const s = typeLines(r.type); if (s.length > 1) { text(c, s[0]!, -370, -18, 128, INK, 740); text(c, s[1]!, -370, 102, 128, INK, 740); } else text(c, s[0]!, -370, 44, 128, INK, 740);
    });
  });

  card('share', `${r.year}. ${mine}: ${num(H0)} ${many(T.watched, H0)}. ${typeName(r.type)}.`, '#0B0A12', CREAM, (c) => {
    [[90, 1660, PINK], [930, 1740, MINT], [990, 1870, Y], [160, 1810, '#19D3FF'], [560, 1800, ORANGE], [760, 1640, PINK], [330, 1650, Y]].forEach(([x, y, f], i) => at(c, x as number, y as number, i * 37, () => box(c, -18, -13, 36, 26, 6, f as string)));
    box(c, 80, 220, 920, 1340, 64, Y);
    text(c, String(r.year), 540, 540, 350, INK, 840, 'center');
    text(c, mine, 140, 640, 46, INK, 800, 'left', 800);
    at(c, 140, 742, -2.5, () => { const s = up(typeName(r.type)); c.font = `900 62px ${FACE}`; if ('letterSpacing' in c) c.letterSpacing = `${-2.2 * TIGHT}px`; const w = c.measureText(s).width; box(c, 0, -66, w + 60, 98, 18, INK); text(c, s, 30, 8, 62, Y, w + 10); });
    const big = text(c, num(H0), 134, 978, 216, INK, 520); text(c, many(T.watched, H0), 134 + big.w + 34, 974, 60, INK, 960 - (134 + big.w + 34));
    const shows = r.topShows.slice(0, r.topFilms.length ? 3 : 4), films = r.topFilms.slice(0, shows.length ? 4 - shows.length : 4), all = [...shows.map((s) => ({ ...s, film: false })), ...films.map((f) => ({ ...f, film: true }))];
    if (shows.length) text(c, shows.length > 1 ? T.topShows : T.topShow, 140, 1070, 38, INK, shows.length * 204 - 18, 'left', 800);
    if (films.length) text(c, films.length > 1 ? T.topFilms : T.topFilm, 140 + shows.length * 204, 1070, 38, INK, films.length * 204 - 18, 'left', 800);
    all.forEach((s, i) => poster(c, pics, s.poster, s.name, 140 + i * 204, 1096, 186, i));
    c.fillStyle = INK; c.fillRect(140, 1414, 800, 6);
    if (icon) { c.save(); c.beginPath(); c.roundRect(140, 1446, 80, 80, 19); c.clip(); picture(c, icon, 140, 1446, 80, 80); c.restore(); }
    text(c, T.make, 244, 1480, 40, INK, 600); text(c, 'wrapped.theopentv.com', 244, 1520, 32, INK, 600, 'left', 700);
  });
  return cards;
}
