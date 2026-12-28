// Pardavėjai ir parduotuvės.
import { api } from '../api.js';
import { day, esc, opts, stars } from '../format.js';
import { CATEGORIES, SELLER_TYPES } from '../shared.js';
import { H, state } from '../state.js';
import { act, card, empty, field, go, logo, moreBtn, page } from '../ui.js';

export default {
  async pardavejas(id) {
    const [d, ls] = await Promise.all([api('GET', '/users/' + id), api('GET', '/listings?seller=' + id)]),
      u = d.user;
    return () =>
      page(`<h1>${esc(u.name)}</h1><p><span class="tag">${SELLER_TYPES[u.sellerType]}</span> ${esc(u.city)}</p>${u.sellerType === 'company' ? `<p>${esc(u.companyName)}, įmonės kodas ${esc(u.companyCode)} <span class="mute">(nurodė pardavėjas, netikrinta)</span></p>` : ''}<p class="mute">Narys nuo ${day(u.createdAt)}</p>${u.away ? '<p><span class="tag">Atostogauja</span> Dalis skelbimų laikinai paslėpta.</p>' : ''}
      <h2>Skelbimai</h2>${ls.items.length ? `<div class="grid" id="results">${ls.items.map(card).join('')}</div>${moreBtn(ls, '/listings?seller=' + id, card)}` : '<p class="mute">Aktyvių skelbimų nėra.</p>'}
      <h2>Atsiliepimai</h2>${u.rating ? `<p>${stars(u.rating)} ${u.rating} iš 5, atsiliepimų: ${u.reviewCount}</p>` : u.buyerRating ? '' : '<p class="mute">Atsiliepimų dar nėra.</p>'}${u.buyerRating ? `<p>Kaip pirkėjas: ${stars(u.buyerRating)} ${u.buyerRating} iš 5, atsiliepimų: ${u.buyerReviewCount}</p>` : ''}<div class="list">${d.reviews.map(r => `<div class="li plain"><div>${stars(r.rating)} <b>${esc(r.author)}</b>${r.about === 'buyer' ? ' <span class="tag">kaip pirkėją</span>' : ''} <span class="mute small">${day(r.createdAt)}</span><p class="pre">${esc(r.body)}</p>${r.reply ? `<p class="mute pre">Atsakymas: ${esc(r.reply)}</p>` : ''}</div>${state.me?.role === 'admin' ? act('adm-review', 'Paslėpti', 'b red', `data-id="${r.id}"`) : ''}</div>`).join('')}</div>
      ${state.me?.id === u.id ? '' : `<div class="row">${act('report', 'Pranešti apie naudotoją', 'b alt', `data-user="${u.id}"`)}${act('block', u.blocked ? 'Atblokuoti' : 'Blokuoti', 'b alt', `data-id="${u.id}" data-on="${u.blocked ? '' : 1}"`)}</div>`}`);
  },
  async imones(_, sp) {
    const d = await api('GET', '/shops?' + sp),
      g = k => sp.get(k) ?? '';
    return () =>
      page(`<h1>Parduotuvės, įmonės ir ūkininkai</h1><form class="filters shopf" data-form="shops">${field('Pavadinimas', 'q', g('q'), 'type="search" maxlength="60"')}${field('Miestas', 'city', g('city'), 'maxlength="60"')}<label>Sritis<select name="field" id="f-field">${opts(CATEGORIES, g('field'), 'Visos')}</select></label><label>Pardavėjas<select name="type" id="f-type">${opts({ company: 'Įmonės', farmer: 'Ūkininkai', self_employed: 'Individuali veikla' }, g('type'), 'Visi')}</select></label><button class="b">Rodyti</button></form>
      ${d.items.length ? `<div class="shops">${d.items.map(s => `<a href="${H}parduotuve/${s.slug}" data-go="parduotuve/${s.slug}">${logo(s)}<div><b>${esc(s.name)}</b><div class="small">${SELLER_TYPES[s.sellerType]}, ${esc(s.city) || 'Lietuva'}</div><div class="small mute">${CATEGORIES[s.field]}. Skelbimų: ${s.listings}${s.rating ? `. Įvertinimas ${s.rating}` : ''}</div></div></a>`).join('')}</div>` : empty('Parduotuvių nerasta.', go('mano-parduotuve', 'Sukurti savo parduotuvę', 'b'), 'verslui')}${d.pages > d.page ? `<p>${go('imones?' + new URLSearchParams({ ...Object.fromEntries(sp), page: d.page + 1 }), 'Kitas puslapis')}</p>` : ''}`);
  },
  async parduotuve(slug) {
    const { shop: s } = await api('GET', '/shops/' + encodeURIComponent(slug)),
      [ls, u] = await Promise.all([api('GET', '/listings?seller=' + s.id), api('GET', '/users/' + s.id)]);
    return () =>
      page(`<div class="shead">${logo(s)}<div class="stack" style="gap:8px"><h1>${esc(s.name)}</h1><p><span class="tag">${SELLER_TYPES[s.sellerType]}</span> ${esc(s.city)}. Sekėjų: ${s.followers}</p>${s.companyName ? `<p class="small mute">${esc(s.companyName)}, įmonės kodas ${esc(s.companyCode)} (nurodė pardavėjas, netikrinta)</p>` : ''}<div class="row">${s.own ? go('mano-parduotuve', 'Redaguoti', 'b') : act('follow', s.following ? 'Nebesekti' : 'Sekti', s.following ? 'b alt' : 'b', `data-id="${s.id}" data-on="${s.following ? '' : 1}"`)}${go('pardavejas/' + s.id, 'Pardavėjo profilis', 'b alt')}</div></div></div>
      <p class="pre">${esc(s.about)}</p>${s.website ? `<p><a href="${esc(s.website)}" target="_blank" rel="nofollow ugc noopener">${esc(s.website.replace(/^https?:\/\/|\/$/g, ''))}</a></p>` : ''}<h2>Prekės</h2>${ls.items.length ? `<div class="grid" id="results">${ls.items.map(card).join('')}</div>${moreBtn(ls, '/listings?seller=' + s.id, card)}` : '<p class="mute">Aktyvių skelbimų nėra.</p>'}<h2>Atsiliepimai</h2>${u.user.rating ? `<p>${stars(u.user.rating)} ${u.user.rating} iš 5 (${u.user.reviewCount})</p>` : '<p class="mute">Atsiliepimų dar nėra.</p>'}`);
  },
  async 'mano-parduotuve'() {
    const { shop: s } = await api('GET', '/me/shop');
    return () =>
      page(
        `<h1>${s ? 'Mano parduotuvė' : 'Sukurkite parduotuvę'}</h1><p>${s ? go('parduotuve/' + s.slug, 'Peržiūrėti viešą puslapį') : 'Viešas puslapis su jūsų prekėmis, aprašymu ir logotipu. Pirkėjai galės jį sekti.'}</p>${s ? `<div class="row">${logo(s)}<label class="b alt pick">Keisti logotipą<input type="file" id="logo-file" accept="image/*"></label></div>` : ''}<form class="stack" data-form="shop">${field('Pavadinimas', 'name', s?.name, 'required minlength="2" maxlength="60"')}<label>Pagrindinė sritis<select name="field" id="f-field" required>${opts(CATEGORIES, s?.field, 'Pasirinkite')}</select></label><label>Aprašymas <small>Bent 20 simbolių</small><textarea name="about" id="f-about" required minlength="20" maxlength="2000">${esc(s?.about)}</textarea></label>${field('Svetainė <small>Nebūtina</small>', 'website', s?.website, 'maxlength="200" inputmode="url"')}<p class="err" role="alert"></p><div><button class="b">${s ? 'Išsaugoti' : 'Sukurti parduotuvę'}</button></div></form><p class="small mute">Įmonė, ūkininkas ar individuali veikla: pardavėjo tipą nurodykite ${go('duomenys', 'savo duomenyse')}.</p>`,
        'narrow',
      );
  },
};
