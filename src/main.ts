import { drawCards, type Card } from './cards';
import { readExport, Unreadable, type Source } from './read';
import { recap, yearOf, type Meta, type Year } from './stats';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const say = (s: string, bad = false) => { $('status').textContent = s; $('status').classList.toggle('bad', bad); };
const WHY: Record<string, string> = {
  broken: 'That ZIP is damaged. Download the export again and try the new one.',
  simklCsv: 'That’s Simkl’s CSV, which keeps only your last episode of each show. Use the ZIP from simkl.com/apps/backup instead.',
  tvtime: 'That’s a TV Time export. This page can’t read it, but the OpenTV app can, Wrapped included.',
  unknown: 'We couldn’t find anything you watched in that file. Use the complete export from Trakt, Letterboxd or Simkl.',
  empty: 'We found your titles, but none of them has a date, so there’s no year to show.',
};

/** Posters and lengths, the most watched first; past the limit a title counts at the average length. */
async function lookUp(y: Year, tick: (done: number, of: number) => void, known?: Record<string, Meta>): Promise<Map<string, Meta>> {
  if (known) return new Map(Object.entries(known));
  const asks = [...y.shows.slice(0, 80).map((s) => [s.key, { tv: s.id }]), ...y.films.slice(0, 120).map((f) => [f.key, { film: f.name.slice(0, 200), year: /^\d{4}$/.test(f.year) ? f.year : '' }])] as [string, object][];
  const out = new Map<string, Meta>();
  let i = 0, done = 0;
  await Promise.all(Array.from({ length: 8 }, async () => {
    while (i < asks.length) {
      const [key, q] = asks[i++]!;
      try {
        const r = await fetch('/api/wrapped', { method: 'POST', body: JSON.stringify(q), signal: AbortSignal.timeout?.(9000) });
        if (r.ok) out.set(key, (await r.json()) as Meta);
      } catch { /* this title goes without its picture */ }
      tick(++done, asks.length);
    }
  }));
  return out;
}

let cards: Card[] = [], at = 0, year = 0, busy = false;

async function make(name: string, bytes: Uint8Array, known?: Record<string, Meta>): Promise<{ cards: Card[]; year: number; source: Source; pictures: boolean }> {
  const { source, rows } = readExport(name, bytes), now = new Date(), y = yearOf(rows, now);
  if (!y) throw new Unreadable('empty');
  const meta = await lookUp(y, (d, of) => say(`Finding posters, ${d} of ${of}`), known);
  return { cards: await drawCards(recap(y, meta, now)), year: y.year, source, pictures: meta.size > 0 };
}

async function open(name: string, bytes: Uint8Array, known?: Record<string, Meta>) {
  if (busy) return;
  busy = true;
  say('Reading your file');
  await new Promise((r) => setTimeout(r, 30)); // the words get on the screen before a big file holds it
  try {
    const got = await make(name, bytes, known);
    ({ cards, year } = got);
    say('');
    $('start').hidden = true; $('deck').hidden = false;
    $('bars').innerHTML = cards.map(() => '<i></i>').join('');
    note = known ? 'This is an example, made from an invented Trakt export.' : got.pictures ? '' : 'We couldn’t load the posters right now, so the hours are estimates.';
    show(0);
    scrollTo(0, 0);
  } catch (e) {
    say(WHY[e instanceof Unreadable ? e.message : 'unknown'] ?? WHY.unknown!, true);
  }
  busy = false;
}
let note = '';

function show(n: number) {
  at = Math.max(0, Math.min(cards.length - 1, n));
  const c = cards[at]!.canvas;
  c.classList.add('in');
  $('slot').replaceChildren(c);
  void fileOf(cards[at]!, at); // ready before the tap: Safari only opens its share sheet straight from one
  [...$('bars').children].forEach((b, i) => b.classList.toggle('on', i <= at));
  $('note').textContent = note;
}

const blob = (c: Card) => new Promise<Blob>((ok, no) => c.canvas.toBlob((b) => (b ? ok(b) : no(new Error('no picture'))), 'image/png'));
const made = new WeakMap<Card, File>();
async function fileOf(c: Card, i: number) {
  if (!made.has(c)) made.set(c, new File([await blob(c)], `opentv-wrapped-${year}-${i + 1}-${c.id}.png`, { type: 'image/png' }));
  return made.get(c)!;
}
function download(f: File) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(f); a.download = f.name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}
async function give(files: File[]) {
  const data = { files };
  if (navigator.canShare?.(data)) {
    try { await navigator.share(data); return; } catch (e) { if ((e as Error).name === 'AbortError') return; }
  }
  for (const f of files) { download(f); await new Promise((r) => setTimeout(r, 250)); }
  $('note').textContent = files.length > 1 ? `Saved ${files.length} pictures to your downloads.` : 'Saved to your downloads.';
}

$('share').onclick = async () => give([await fileOf(cards[at]!, at)]);
$('save').onclick = async () => { download(await fileOf(cards[at]!, at)); $('note').textContent = 'Saved to your downloads.'; };
$('all').onclick = async () => give(await Promise.all(cards.map(fileOf)));
$('other').onclick = () => { $('deck').hidden = true; $('start').hidden = false; scrollTo(0, 0); $('file').focus(); };
$('prev').onclick = () => show(at - 1);
$('next').onclick = () => show(at + 1);
addEventListener('keydown', (e) => { if ($('deck').hidden) return; if (e.key === 'ArrowRight') show(at + 1); if (e.key === 'ArrowLeft') show(at - 1); });

const input = $<HTMLInputElement>('file');
const take = async (f?: File | null) => { if (f) await open(f.name, new Uint8Array(await f.arrayBuffer())); };
input.onchange = async () => { await take(input.files?.[0]); input.value = ''; };
addEventListener('dragover', (e) => { e.preventDefault(); document.body.classList.add('over'); });
addEventListener('dragleave', (e) => { if (!e.relatedTarget) document.body.classList.remove('over'); });
addEventListener('drop', (e) => { e.preventDefault(); document.body.classList.remove('over'); if (!$('start').hidden) void take(e.dataTransfer?.files[0]); });
const example = async () => new Uint8Array(await (await fetch('/wrapped/example.zip')).arrayBuffer());
const titles = async () => (await (await fetch('/wrapped/example.json')).json()) as Record<string, Meta>; // the example asks the lookup for nothing
$('example').onclick = async () => { try { await open('example.zip', await example(), await titles()); } catch { say('The example didn’t load. Try again.', true); } };

// three real cards beside the headline, made by the same code from the example
void (async () => {
  try {
    const { rows } = readExport('example.zip', await example()), now = new Date(), y = yearOf(rows, now)!;
    const three = await drawCards(recap(y, await lookUp(y, () => {}, await titles()), now)), pick = (id: string) => three.find((c) => c.id === id)!.canvas;
    $('fan').replaceChildren(pick('shows'), pick('days'), pick('share'));
  } catch { /* the page works without them */ }
})();
