import { countOnce } from './count';
import { drawCards, type Card } from './cards';
import { readExport, TMDB_FROM, Unreadable, type Source } from './read';
import { recap, yearOf, type Meta, type Year } from './stats';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const say = (s: string, bad = false) => { $('status').textContent = s; $('status').classList.toggle('bad', bad); };
const WHY: Record<string, string> = {
  broken: 'That ZIP is damaged. Download the export again and try the new one.',
  simklCsv: 'That’s Simkl’s CSV, which keeps only your last episode of each show. Use the ZIP from simkl.com/apps/backup instead.',
  unknown: 'We couldn’t find anything you watched in that file. Use the complete export from one of the apps listed below.',
  empty: 'We found your titles, but none of them has a date, so there’s no year to show.',
};

/** Posters and lengths, the most watched first; past the limit a title counts at the average length. */
async function lookUp(y: Year, tick: (done: number, of: number) => void, known?: Record<string, Meta>): Promise<Map<string, Meta>> {
  if (known) return new Map(Object.entries(known));
  const asks = [...y.shows.slice(0, 80).map((s) => [s.key, +s.id >= TMDB_FROM ? { tmdb: String(+s.id - TMDB_FROM) } : { tv: s.id, name: s.name.slice(0, 200) }]), ...y.films.slice(0, 120).map((f) => [f.key, { film: f.name.slice(0, 200), year: /^\d{4}$/.test(f.year) ? f.year : '' }])] as [string, object][];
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

async function make(name: string, bytes: Uint8Array, known?: Record<string, Meta>): Promise<{ cards: Card[]; year: number; source: Source; pictures: boolean; others: number[] }> {
  const { source, rows } = readExport(name, bytes), now = new Date(), y = yearOf(rows, now);
  if (!y) throw new Unreadable('empty');
  const meta = await lookUp(y, (d, of) => say(`Finding posters, ${d} of ${of}`), known);
  return { cards: await drawCards(recap(y, meta, now)), year: y.year, source, pictures: meta.size > 0, others: source === 'serializd' ? [] : y.others };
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
    $('bars').innerHTML = '<i></i>'.repeat(cards.length + 1);
    const n = got.others.length, closed = got.source === 'serializd'; // the app can't open this one, so it isn't promised
    $('same').hidden = closed; $('new').hidden = !closed;
    $('years').textContent = n > 1 ? `Your file has ${n} more years.` : n ? `Your file has ${got.others[0]} too.` : closed ? 'Next year’s can make itself.' : 'Want every month too?';
    $('more').textContent = n > 1 ? `Your file has ${n} more years. See how to get them` : n ? `Your file has ${got.others[0]} too. See how to get it` : closed ? 'Next year’s can make itself. See how' : 'Every month is in the app. See how';
    note = known ? 'This is an example, made from an invented Trakt export.' : got.pictures ? '' : 'We couldn’t load the posters right now, so the hours are estimates.';
    show(0);
    scrollTo(0, 0);
    if (!known) try { void countOnce(location.hostname, localStorage, (u, o) => fetch(u, o)); } catch { /* storage is switched off: not counted */ }
  } catch (e) {
    say(WHY[e instanceof Unreadable ? e.message : 'unknown'] ?? WHY.unknown!, true);
  }
  busy = false;
}
let note = '';

function show(n: number) {
  at = Math.max(0, Math.min(cards.length, n));
  const card = cards[at], last = !card;
  $('invite').hidden = !last; $('stage').hidden = last;
  for (const id of ['share', 'save', 'more']) $(id).hidden = last;
  $('back').hidden = !last;
  [...$('bars').children].forEach((b, i) => b.classList.toggle('on', i <= at));
  $('note').textContent = last ? '' : note;
  if (last) { scrollTo(0, 0); return; } // after the last card: the way into the app
  card.canvas.classList.add('in');
  $('slot').replaceChildren(card.canvas);
  void fileOf(card, at); // ready before the tap: Safari only opens its share sheet straight from one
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
$('more').onclick = () => show(cards.length);
$('back').onclick = () => show(cards.length - 1);
$('prev').onclick = () => show(at - 1);
$('next').onclick = () => show(at + 1);
addEventListener('keydown', (e) => { if ($('deck').hidden) return; if (e.key === 'ArrowRight') show(at + 1); if (e.key === 'ArrowLeft') show(at - 1); });

const input = $<HTMLInputElement>('file');
const take = async (f?: File | null) => { if (f) await open(f.name, new Uint8Array(await f.arrayBuffer())); };
input.onchange = async () => { await take(input.files?.[0]); input.value = ''; };
addEventListener('dragover', (e) => { e.preventDefault(); document.body.classList.add('over'); });
addEventListener('dragleave', (e) => { if (!e.relatedTarget) document.body.classList.remove('over'); });
addEventListener('drop', (e) => { e.preventDefault(); document.body.classList.remove('over'); if (!$('start').hidden) void take(e.dataTransfer?.files[0]); });
const example = async () => new Uint8Array(await (await fetch('/example.zip')).arrayBuffer());
const titles = async () => (await (await fetch('/example.json')).json()) as Record<string, Meta>; // the example asks the lookup for nothing
$('example').onclick = async () => { try { await open('example.zip', await example(), await titles()); } catch { say('The example didn’t load. Try again.', true); } };

// three real cards beside the headline, made by the same code from the example
void (async () => {
  try {
    const { rows } = readExport('example.zip', await example()), now = new Date(), y = yearOf(rows, now)!;
    const three = await drawCards(recap(y, await lookUp(y, () => {}, await titles()), now)), pick = (id: string) => three.find((c) => c.id === id)!.canvas;
    $('fan').replaceChildren(pick('shows'), pick('days'), pick('share'));
  } catch { /* the page works without them */ }
})();
