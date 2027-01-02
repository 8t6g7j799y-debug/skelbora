// Skelbimas, parduotuvė ir įkėlimas iš lentelės.
import { api } from '../api.js';
import { saveBulk } from '../components/bulk.js';
import { dropLocal, saveDraft } from '../components/draft.js';
import { formState } from '../components/listing-form.js';
import { needsSync, syncPics } from '../components/pics.js';
import { esc, euros, priceOf } from '../format.js';
import { nav, render } from '../router.js';
import { CATEGORIES, parseTable, tableToListings } from '../shared.js';
import { state } from '../state.js';
import { act, toast } from '../ui.js';

export default {
  async bundle(f) {
    await api('POST', '/me/bundle', { two: Number(f.two), more: Number(f.more) });
    toast('Nuolaida išsaugota.');
    render(true);
  },
  async tax(f) {
    await api('PUT', '/me/tax', f);
    toast('Duomenys išsaugoti.');
    render();
  },
  import(f) {
    const out = document.getElementById('imp-out');
    out.innerHTML = '';
    state.view.rows = null;
    const rows = tableToListings(parseTable(f.text), { city: state.me.city, confirm: f.confirm === 'on' }),
      bad = rows.filter(r => r.error);
    state.view.rows = rows;
    out.innerHTML = bad.length
      ? `<h2>Reikia pataisyti: ${bad.length} iš ${rows.length}</h2><p>Kol yra klaidų, nieko neįkeliame. Pataisykite lentelę ir patikrinkite dar kartą.</p><div class="list">${bad.map(r => `<div class="li plain"><div><b>${r.row} eilutė${r.title ? `: ${esc(r.title)}` : ''}</b><p class="err">${esc(r.error)}</p></div></div>`).join('')}</div>`
      : `<h2>Viskas tinka: ${rows.length}</h2><div class="list">${rows
          .slice(0, 50)
          .map(
            ({ item: l }) =>
              `<div class="li plain"><div><b>${esc(l.title)}</b><br><span class="mute small">${CATEGORIES[l.category]}, ${esc(l.city)}${l.stock > 1 ? `, ${l.stock} vnt.` : ''}</span></div><b>${priceOf(l)}</b></div>`,
          )
          .join(
            '',
          )}</div>${rows.length > 50 ? `<p class="mute">Ir dar ${rows.length - 50}.</p>` : ''}<label class="ck"><input type="checkbox" id="imp-pub"><span>Skelbti iš karto, be nuotraukų</span></label><p class="small mute">Nepažymėjus skelbimai bus paslėpti: pridėsite nuotraukas ir aktyvinsite patys.</p><div>${act('imp-go', 'Įkelti skelbimus')}</div>`;
    out.scrollIntoView({ block: 'start', behavior: 'smooth' });
  },
  async shop(f) {
    await api('PUT', '/me/shop', f);
    toast('Išsaugota.');
    render(true);
  },
  async listing(f, el) {
    const st = formState(el);
    if (f.stock != null && !/^\d+$/.test(f.stock.trim())) throw new Error('Kiekį įveskite sveikuoju skaičiumi.');
    const v = state.view,
      body = { ...f, ...st, priceCents: euros(f.price), confirm: f.confirm === 'on' },
      isNew = !v.id,
      photos = async job => {
        try {
          await job();
        } catch (e) {
          throw new Error(`${v.id ? 'Skelbimas išsaugotas, bet nuotraukos' : 'Nuotraukos'} įkelti nepavyko: ${e.message}`, { cause: e });
        }
      };
    if (isNew) {
      clearTimeout(v.timer);
      await photos(() => saveDraft(v).catch(e => (v.draftId || e.network ? Promise.reject(e) : null))); // pasiekus juodraščių ribą skelbti vis tiek galima
      v.id = (await api('POST', '/listings', { ...body, draft: v.draftId })).id;
      dropLocal();
      if (v.draftId) Object.assign(v, { draftId: null, draft: false });
    } else await api('PATCH', '/listings/' + v.id, body);
    if (needsSync(v)) await photos(() => syncPics(v, '/listings/' + v.id));
    if (isNew && v.queue) {
      const { items } = await api('GET', '/drafts').catch(() => ({ items: [] }));
      if (items.length) {
        toast(`Paskelbta. Liko juodraščių: ${items.length}.`);
        return nav(`ikelti?juodrastis=${items.at(-1).id}&eile=1`, true);
      }
    }
    toast(isNew ? 'Skelbimas paskelbtas.' : 'Išsaugota.');
    nav('skelbimas/' + v.id, isNew);
  },
  async bulk(f, el) {
    const n = await saveBulk({ city: f.city, delivery: new FormData(el).getAll('delivery') });
    toast(`Paruošta juodraščių: ${n}.`);
    nav('juodrasciai', true);
  },
};
