// Sudeda svetainę ir netikrą serverį į vieną failą: dist/index.html
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
const rd = (p, enc = 'utf8') => readFile(new URL('../' + p, import.meta.url), enc);
let css = await rd('web/style.css');
for (const f of ['latin', 'latin-ext']) {
  const n = `onest-${f}-wght-normal.woff2`;
  css = css.replace(`url(fonts/${n})`, `url(data:font/woff2;base64,${await rd('web/fonts/' + n, 'base64')})`);
}
// DEMO_PHOTOS – aplankas su savo prekėmis demonstracijai: skelbimai.json ir nuotraukos. Į saugyklą jų nekeliame.
const own = process.env.DEMO_PHOTOS,
  extra = own ? JSON.parse(await readFile(path.join(own, 'skelbimai.json'), 'utf8')) : [];
for (const l of extra)
  l.photos = await Promise.all(l.photos.map(async f => 'data:image/jpeg;base64,' + (await readFile(path.join(own, f), 'base64'))));
const bundle = await build({
  define: { DEMO_EXTRA: JSON.stringify(extra) },
  entryPoints: [fileURLToPath(new URL('demo-entry.js', import.meta.url))],
  bundle: true,
  write: false,
  format: 'esm',
  charset: 'utf8',
  target: 'es2022',
});
const js = bundle.outputFiles[0].text;
await mkdir(new URL('../dist/', import.meta.url), { recursive: true });
await writeFile(
  new URL('../dist/index.html', import.meta.url),
  `<!DOCTYPE html>
<html lang="lt"><head><meta charset="utf-8"><title>SKELBORA demonstracija</title>
<meta name="claude:search" content="Interaktyvi lietuviškos skelbimų ir prekybos platformos SKELBORA demonstracija. Galima ieškoti skelbimų, siųsti pirkimo užklausas, rašyti žinutes, valdyti užsakymus ir persijungti tarp pirkėjo, pardavėjo ir administratoriaus. Tamsiai mėlyna, balta ir oranžinė, su kategorijų iliustracijomis.">
<meta name="viewport" content="width=device-width, initial-scale=1"><style>${css}</style></head><body><div id="app"></div>
<script type="module">
${js.replace(/<\/script/gi, '<\\/script')}
</script></body></html>`,
);
console.log('Paruošta: dist/index.html');
