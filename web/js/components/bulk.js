// Kelių daiktų įkėlimas: daug nuotraukų suskirstoma į daiktus, kiekvienam paruošiamas juodraštis.
import { api } from '../api.js';
import { icon } from '../art.js';
import { esc } from '../format.js';
import { MAX_IMAGES, fold, guess } from '../shared.js';
import { state } from '../state.js';
import { act, toast } from '../ui.js';
import { shrink } from './photos.js';
import { picState, syncPics } from './pics.js';

export const BULK_MAX = 60;
const count = v => v.groups.reduce((n, g) => n + g.pics.length, 0);
export const newGroup = pics => ({ ...picState(), pics, title: '', price: '' });

/**
 * Pirmas spėjimas: iš eilės, per pusę minutės darytos nuotraukos rodo tą patį daiktą.
 * Jei telefonas laiko nepasako (visų toks pat), kiekviena nuotrauka – atskiras daiktas.
 */
export function splitByTime(pics, gap = 30e3) {
  const known = new Set(pics.map(p => p.at)).size > pics.length / 2,
    out = [];
  for (const p of pics) {
    const last = out.at(-1),
      near = known && last && last.length < MAX_IMAGES && Math.abs(p.at - last.at(-1).at) <= gap;
    near ? last.push(p) : out.push([p]);
  }
  // Viskas vienoje krūvoje beveik visada reiškia, kad laikas – įkėlimo, o ne fotografavimo.
  return out.length === 1 && pics.length > 3 ? pics.map(p => [p]) : out;
}
export function readBulk() {
  const v = state.view;
  document.querySelectorAll('#bulk .bitem').forEach((el, i) => {
    v.groups[i].title = el.querySelector('[data-b=title]').value;
    v.groups[i].price = el.querySelector('[data-b=price]').value;
  });
}
export function drawBulk() {
  const v = state.view,
    box = document.getElementById('bulk'),
    n = v.groups.length;
  let no = 0;
  box.innerHTML = v.groups
    .map(
      (g, i) =>
        `<section class="bitem" aria-label="${i + 1} daiktas"><div class="row sp"><h2>${i + 1} daiktas</h2>${i && v.groups[i - 1].pics.length + g.pics.length <= MAX_IMAGES ? act('bulk-join', 'Tas pats, kas viršuje', 'b alt sm', `data-g="${i}"`) : ''}</div><div class="thumbs">${g.pics
          .map(
            (p, k) =>
              `<div><img src="${esc(p.url)}" alt="${++no} nuotrauka">${k ? act('bulk-split', 'Kitas daiktas', 'cut', `data-g="${i}" data-k="${k}" aria-label="Nuo ${no} nuotraukos prasideda kitas daiktas"`) : ''}${act('bulk-rm', icon('close'), 'x', `data-g="${i}" data-k="${k}" aria-label="Pašalinti ${no} nuotrauką"`)}</div>`,
          )
          .join(
            '',
          )}</div><div class="two duo"><label>Pavadinimas<input data-b="title" maxlength="90" value="${esc(g.title)}" placeholder="Pvz., vaikiška striukė"></label><label>Kaina, €<input data-b="price" inputmode="decimal" maxlength="12" value="${esc(g.price)}"></label></div></section>`,
    )
    .join('');
  document.getElementById('bulk-more').hidden = !n;
  document.getElementById('bulk-go').textContent = `Išsaugoti juodraščius (${n})`;
  document.getElementById('bulk-one').hidden = n === count(v);
}
export async function addBulk(files) {
  const v = state.view,
    say = document.getElementById('bulk-say'),
    room = BULK_MAX - count(v),
    list = [...files].slice(0, room),
    pics = [];
  readBulk();
  for (const [i, f] of list.entries()) {
    say.textContent = `Ruošiamos nuotraukos: ${i + 1} iš ${list.length}`;
    try {
      const blob = await shrink(f);
      // Sąraše rodomos mažos kopijos: kelios dešimtys didelių nuotraukų telefonui per sunku.
      pics.push({ blob, url: URL.createObjectURL(await shrink(blob, 320)), at: f.lastModified });
    } catch (e) {
      toast(e.message);
    }
    if (v !== state.view) return;
  }
  readBulk(); // kol ruošėme, žmogus galėjo rašyti
  v.groups.push(...splitByTime(pics).map(newGroup));
  say.textContent =
    files.length > room
      ? `Vienu kartu tinka iki ${BULK_MAX} nuotraukų, todėl paėmėme ne visas.`
      : 'Patikrinkite, ar nuotraukos suskirstytos teisingai.';
  drawBulk();
}
export async function saveBulk(common) {
  const v = state.view,
    say = document.getElementById('bulk-say'),
    all = v.groups.length;
  readBulk();
  while (v.groups.length) {
    say.textContent = `Saugoma: ${all - v.groups.length + 1} iš ${all}`;
    const g = v.groups[0],
      form = { ...common, title: g.title.trim(), price: g.price.trim(), condition: 'good', allowOffers: true, ...guess(fold(g.title)) };
    // Nutrūkus ryšiui išsaugoti daiktai iš sąrašo jau dingę, todėl spaudžiant dar kartą jie nesikartoja.
    try {
      if (!g.draftId) g.draftId = (await api('POST', '/drafts', { form })).id;
      else await api('PUT', '/drafts/' + g.draftId, { form });
      await syncPics(g, '/drafts/' + g.draftId);
    } catch (e) {
      say.textContent = '';
      drawBulk();
      throw new Error(`Išsaugota ${all - v.groups.length} iš ${all}. ${e.message}`, { cause: e });
    }
    v.groups.shift();
  }
  return all;
}
