// node build.mjs → site/ (a page in every language of words/, script, pictures, example). node build.mjs test → .test/ for test.mjs
import { buildSync } from 'esbuild';
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fill, LANGS, pageOf } from './pages.mjs';
import { createHash } from 'node:crypto';
const common = { bundle: true, minify: true, loader: { '.png': 'dataurl' }, logLevel: 'warning' };
if (process.argv[2] === 'test') buildSync({ ...common, entryPoints: ['src/lib.ts'], outfile: '.test/lib.mjs', format: 'esm', platform: 'node', minify: false });
else {
  const js = buildSync({ ...common, entryPoints: ['src/main.ts'], write: false, format: 'iife', target: ['safari15', 'chrome100', 'firefox100'] }).outputFiles[0].text;
  const v = createHash('md5').update(js).digest('hex').slice(0, 8);
  mkdirSync('site', { recursive: true });
  cpSync('public', 'site', { recursive: true });
  writeFileSync('site/wrapped.js', js);
  const page = readFileSync('page.html', 'utf8'), css = readFileSync('style.css', 'utf8');
  for (const l of LANGS) {
    mkdirSync(`site${pageOf(l)}`, { recursive: true });
    writeFileSync(`site${pageOf(l)}index.html`, fill(page, l, { css, v }));
  }
  cpSync('sample/trakt-export.zip', 'site/example.zip');
  cpSync('sample/titles.json', 'site/example.json');
  console.log(Math.round(js.length / 1024) + ' KB of script');
}
