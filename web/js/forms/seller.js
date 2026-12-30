// Skelbimas, parduotuvė ir įkėlimas iš lentelės.
import { api } from '../api.js';
import { dropDraft } from '../components/draft.js';
import { formState } from '../components/listing-form.js';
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
    const body = { ...f, ...st, priceCents: euros(f.price), confirm: f.confirm === 'on' },
      isNew = !state.view.id;
    if (isNew) {
      state.view.id = (await api('POST', '/listings', body)).id;
      dropDraft();
      state.view.draft = false;
    } else await api('PATCH', '/listings/' + state.view.id, body);
    while (state.view.files.length) {
      // įkėlus dalį nuotraukų ir nutrūkus ryšiui, galima tęsti nuo tos pačios vietos
      const x = state.view.files[0];
      let im;
      try {
        im = await api('POST', `/listings/${state.view.id}/images`, x.blob, true);
      } catch (e) {
        throw new Error(`Skelbimas išsaugotas, bet nuotraukos įkelti nepavyko: ${e.message}`, { cause: e });
      }
      state.view.images.push(im);
      state.view.files.shift();
    }
    toast(isNew ? 'Skelbimas paskelbtas.' : 'Išsaugota.');
    nav('skelbimas/' + state.view.id);
  },
};
