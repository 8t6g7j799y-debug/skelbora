// Skelbimo forma, kurios laukai priklauso nuo kategorijos.
import { icon } from '../art.js';
import { esc, opts } from '../format.js';
import { CATEGORIES, CONDITIONS, CONFIRM, DELIVERY, MAX_IMAGES, PARCELS, SUBS, attrsFor, isContact, parcelFor } from '../shared.js';
import { state } from '../state.js';
import { act, brandList, field } from '../ui.js';

export const attrFields = (list, v = {}) =>
  list
    .map(a => {
      const need = typeof a.req === 'function' ? a.req(v) : a.req,
        lab = need || !a.req ? `${a.label}${a.req ? '' : ' <small>Nebūtina</small>'}` : `${a.label} <small>Nebūtina</small>`,
        r = need ? ' required' : '';
      return a.options
        ? `<label>${lab}<select name="attr_${a.k}" id="f-attr_${a.k}"${r}><option value="">Pasirinkite</option>${a.options.map(o => `<option${o === v[a.k] ? ' selected' : ''}>${o}</option>`).join('')}</select></label>`
        : field(lab, 'attr_' + a.k, v[a.k], (a.type === 'num' ? 'inputmode="numeric" maxlength="8"' : 'maxlength="60"' + brandList(a)) + r);
    })
    .join('');

/** Formos dalis, kuri priklauso nuo kategorijos. */
export const dynFields = l => {
  const c = l.category,
    contact = isContact(c, l.sub),
    price =
      c === 'darbas'
        ? 'Siūlomas atlyginimas nuo, € (bruto)'
        : contact
          ? 'Kaina, € <small>0, jei sutartinė</small>'
          : `Kaina, €${l.stock > 1 ? ' už vienetą' : ''} <small>0, jei atiduodate</small>`;
  return `<div class="two">${SUBS[c] ? `<label>Pogrupis<select name="sub" id="f-sub" required>${opts(SUBS[c], l.sub, 'Pasirinkite')}</select></label>` : ''}${contact ? '' : `<label>Būklė<select name="condition" id="f-condition">${opts(CONDITIONS, l.condition === 'na' ? 'good' : l.condition)}</select></label>`}</div><div class="${contact ? 'stack' : 'two duo'}">${field(price, 'price', l.price ?? '', 'required inputmode="decimal"')}${contact ? '' : field('Kiekis, vnt.', 'stock', l.stock ?? 1, 'inputmode="numeric" required maxlength="6"')}</div>${state.feat?.payments && !contact ? '<p class="small mute">Gausite visą savo kainą: mokestį už apsaugą ir siuntimą sumoka pirkėjas.</p>' : ''}<div class="two">${attrFields(attrsFor(c, l.sub), l.attrs)}</div>
    ${c === 'gyvunams' && contact ? '<p class="small mute">Parduodant gyvūną skelbime reikia nurodyti registracijos numerį, amžių ir kilmės šalį, o šuniui, katei ar šeškui – ir mikroschemą.</p>' : c === 'nt' ? '<p class="small mute">Parduodant ar nuomojant pastatą skelbime nurodoma energinio naudingumo klasė iš sertifikato.</p>' : c === 'darbas' ? '<p class="small mute">Darbo skelbime darbdavys privalo nurodyti siūlomą atlyginimą arba jo intervalą. Reikalavimų dėl lyties, amžiaus ar šeimos rašyti negalima.</p>' : ''}
    ${
      contact
        ? ''
        : `<fieldset><legend>Kaip galėsite perduoti prekę?</legend>${Object.entries(DELIVERY)
            .filter(([k]) => k === 'pickup' || !state.feat?.courier || Object.keys(state.feat.courier.prices[k] ?? {}).length)
            .map(
              ([k, v]) =>
                `<label class="ck"><input type="checkbox" name="delivery" value="${k}"${l.delivery?.includes(k) ? ' checked' : ''}>${v}</label>`,
            )
            .join(
              '',
            )}<label>Siuntos dydis <small>Jei siųsite. Nuo jo priklauso siuntimo kaina pirkėjui</small><select name="parcel" id="f-parcel">${opts(PARCELS, l.parcel ?? parcelFor(c, l.sub))}</select></label></fieldset><label class="ck"><input type="checkbox" name="allowOffers"${l.allowOffers !== false ? ' checked' : ''}><span>Pirkėjai gali siūlyti savo kainą</span></label>`
    }
    ${CONFIRM[c] ? `<label class="ck"><input type="checkbox" name="confirm" required><span>${CONFIRM[c]}</span></label>` : ''}`;
};

export const formState = el => {
  const f = Object.fromEntries(new FormData(el));
  // Kol pardavėjas dydžio nepakeitė pats, jis parenkamas pagal pogrupį.
  if (!el.dataset.parcel) delete f.parcel;
  return {
    ...f,
    attrs: Object.fromEntries(
      Object.entries(f)
        .filter(([k]) => k.startsWith('attr_'))
        .map(([k, v]) => [k.slice(5), v]),
    ),
    delivery: el.querySelector('[name=delivery]') ? new FormData(el).getAll('delivery') : (state.view.delivery ?? ['pickup']),
    stock: Number(f.stock) || 1,
    allowOffers: el.allowOffers ? el.allowOffers.checked : true,
  };
};

export const listingForm =
  l => `<h1>${l.id ? 'Redaguokite skelbimą' : 'Naujas skelbimas'}</h1><form class="stack" data-form="listing"><fieldset><legend>Nuotraukos, iki ${MAX_IMAGES} <small>Pirmoji rodoma paieškoje. Palieskite, kad pasuktumėte ar apkirptumėte</small></legend><div class="thumbs" id="pics"></div></fieldset>
  ${field('Pavadinimas', 'title', l.title, 'required minlength="5" maxlength="90" placeholder="Pvz., medinė virtuvės kėdė"')}
  <div class="two"><label>Kategorija<select name="category" id="f-category" required>${opts(CATEGORIES, l.category, 'Pasirinkite')}</select></label>${field('Miestas', 'city', l.city, 'required maxlength="60"')}</div>
  <label>Aprašymas<textarea name="description" id="f-description" required minlength="10" maxlength="4000" placeholder="Būklė, matmenys, trūkumai">${esc(l.description)}</textarea></label>
  <div id="hint" class="stack" role="status"></div><div class="stack" id="dyn">${dynFields({ ...l, price: l.price ?? (l.priceCents != null ? String(l.priceCents / 100).replace('.', ',') : '') })}</div><p class="err" role="alert"></p><button class="b">${l.id ? 'Išsaugoti' : 'Paskelbti'}</button></form>`;

export function drawPics() {
  const box = document.getElementById('pics'),
    n = state.view.images.length + state.view.files.length;
  const arrow = (old, k, by, no) =>
      act(
        'move',
        icon(by < 0 ? 'back' : 'next'),
        'mv',
        `data-old="${old}" data-k="${k}" data-by="${by}" aria-label="${no} nuotrauką perkelti ${by < 0 ? 'pirmyn' : 'atgal'}"`,
      ),
    cells = (list, old, before) =>
      list
        .map((x, k) => {
          const no = before + k + 1;
          return `<div>${act('edit-photo', `<img src="${esc(x.url)}" alt="">`, 'see', `aria-label="${no} nuotrauką pasukti ar apkirpti" data-old="${old}" data-k="${k}"`)}${no === 1 ? '<span class="tag hot">Pirma</span>' : ''}<span class="mvs">${k ? arrow(old, k, -1, no) : '<i></i>'}${k < list.length - 1 ? arrow(old, k, 1, no) : ''}</span>${act(
            old ? 'rm-old' : 'rm-new',
            icon('close'),
            'x',
            `aria-label="Pašalinti ${no} nuotrauką" ${old ? `data-id="${x.id}"` : `data-k="${k}"`}`,
          )}</div>`;
        })
        .join('');
  box.innerHTML =
    cells(state.view.images, 1, 0) +
    cells(state.view.files, 0, state.view.images.length) +
    (n < MAX_IMAGES ? `<label class="addpic">${icon('plus')}Pridėti<input type="file" id="file" accept="image/*" multiple></label>` : '');
}
