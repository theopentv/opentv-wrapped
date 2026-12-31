// One page per file in words/: English at /, the others at /<language>/. The languages of theopentv.com.
import { readFileSync } from 'node:fs';
export const LANGS = ['en', 'ar', 'fr', 'it', 'es', 'pt-br', 'de', 'tr', 'pl'];
export const words = (l) => JSON.parse(readFileSync(new URL(`./words/${l}.json`, import.meta.url), 'utf8'));
export const pageOf = (l) => (l === 'en' ? '/' : `/${l}/`);
const SITE = 'https://wrapped.theopentv.com', all = LANGS.map((l) => [l, words(l)]);
export function fill(page, l, more) {
  const w = words(l), { js, card, lang } = w;
  const v = {
    ...w, ...more, dir: l === 'ar' ? 'rtl' : 'ltr', path: pageOf(l),
    alternates: [...all.map(([k, x]) => [x.lang, pageOf(k)]), ['x-default', '/']].map(([h, p]) => `<link rel="alternate" hreflang="${h}" href="${SITE}${p}" />`).join('\n'),
    links: all.map(([k, x]) => `<a href="${pageOf(k)}" hreflang="${x.lang}" lang="${x.lang}"${k === l ? ' aria-current="true"' : ''}>${x.name}</a>`).join(''),
    words: JSON.stringify({ lang, js, card }).replaceAll('<', '\\u003c'),
  };
  return page.replace(/\{\{(\w+)\}\}/g, (_, k) => { if (typeof v[k] !== 'string') throw new Error(`${l}: no word for ${k}`); return v[k]; });
}
