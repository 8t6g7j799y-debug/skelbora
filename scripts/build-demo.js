// Sudeda svetainę ir netikrą serverį į vieną failą: dist/index.html
import { readFile, writeFile, mkdir } from 'node:fs/promises';
const rd = (p, enc = 'utf8') => readFile(new URL('../' + p, import.meta.url), enc);
let css = await rd('web/style.css');
for (const f of ['latin', 'latin-ext']) { const n = `onest-${f}-wght-normal.woff2`; css = css.replace(`url(fonts/${n})`, `url(data:font/woff2;base64,${await rd('web/fonts/' + n, 'base64')})`); }
const js = (await Promise.all(['web/js/shared.js', 'web/js/art.js', 'scripts/demo-data.js', 'scripts/demo-mock.js', 'web/js/app.js'].map(async (f, i) => { const s = (await rd(f)).replace(/^import .*$/gm, '').replace(/^export /gm, ''); return f.endsWith('art.js') ? s.replace(/^const n = .*$/m, m => 'const [art, icon] = (() => {\n' + m).replace(/^const (art|icon) = /gm, 'const _$1 = ') + 'return [_art, _icon]; })();\n' : s; }))).join('\n');
await mkdir(new URL('../dist/', import.meta.url), { recursive: true });
await writeFile(new URL('../dist/index.html', import.meta.url), `<!DOCTYPE html>
<html lang="lt"><head><meta charset="utf-8"><title>SKELBORA demonstracija</title>
<meta name="claude:search" content="Interaktyvi lietuviškos skelbimų ir prekybos platformos SKELBORA demonstracija. Galima ieškoti skelbimų, siųsti pirkimo užklausas, rašyti žinutes, valdyti užsakymus ir persijungti tarp pirkėjo, pardavėjo ir administratoriaus. Tamsiai mėlyna, balta ir oranžinė, su kategorijų iliustracijomis.">
<meta name="viewport" content="width=device-width, initial-scale=1"><style>${css}</style></head><body><div id="app"></div>
<script type="module">
${js.replace(/<\/script/gi, '<\\/script')}
</script></body></html>`);
console.log('Paruošta: dist/index.html');
