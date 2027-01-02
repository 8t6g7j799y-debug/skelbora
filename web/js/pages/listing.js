// Skelbimas, jo įdėjimas ir redagavimas.
import { loadDraft } from '../components/draft.js';
import { hint } from '../components/hint.js';
import { api, features } from '../api.js';
import { art, icon } from '../art.js';
import { drawPics, listingForm } from '../components/listing-form.js';
import { remember } from '../components/recent.js';
import { ago, day, esc, eur, priceOf, stars, when } from '../format.js';
import { CATEGORIES, CONDITIONS, DELIVERY, LISTING_STATUS, SELLER_TYPES, SUBS, attrsFor, isContact } from '../shared.js';
import { DEMO, state } from '../state.js';
import { act, avatar, card, favLabel, go, page, safePrice, toast, bundleText } from '../ui.js';

export const ownBtns = l =>
  (l.multi ? `<div>${act('stock', 'Pakeisti kiekį', 'b alt')}</div>` : '') +
  (l.status === 'reserved'
    ? '<p class="small">Skelbimas rezervuotas pagal priimtą užsakymą.</p>'
    : `<div class="row">${l.status === 'active' ? act('st', 'Pratęsti 60 dienų', 'b alt', 'data-to="active"') + act('st', 'Paslėpti', 'b alt', 'data-to="hidden"') + act('st', 'Parduota kitur', 'b alt', 'data-to="sold"') : act('st', 'Aktyvinti', 'b alt', 'data-to="active"')}${act('st', 'Pašalinti', 'b red', 'data-to="removed"')}</div>`);

/** Telefone pirkimo mygtukas lieka po ranka, kai pagrindinio nesimato. Kartu atnaujinamas nuotraukos numeris. */
function watchListing() {
  const bar = document.querySelector('.buybar'),
    main = document.querySelector('.info [data-act=buy], .info [data-act=write]'),
    gal = document.querySelector('.galbox .gal'),
    count = document.querySelector('.galbox .count');
  if (bar && main)
    new IntersectionObserver(
      ([e]) => {
        bar.hidden = e.isIntersecting;
      },
      { rootMargin: '0px 0px -70px' }, // po apatiniu meniu esantis mygtukas nesimato
    ).observe(main);
  if (count)
    gal.addEventListener('scroll', () => {
      count.textContent = `${Math.round(gal.scrollLeft / gal.clientWidth) + 1} / ${gal.children.length}`;
    });
}

export default {
  async skelbimas(id) {
    const [fs, { listing: l }, sim] = await Promise.all([
        features(),
        api('GET', '/listings/' + id),
        api('GET', `/listings/${id}/similar`).catch(() => ({ items: [] })),
      ]),
      contact = isContact(l.category, l.sub),
      of = l.offer,
      more = await api('GET', '/listings?seller=' + l.sellerId).catch(() => ({ items: [] })),
      others = more.items.filter(x => x.id !== l.id).slice(0, 5),
      buyText = safePrice(l) || (fs.payments && l.delivery.some(d => d !== 'pickup')) ? 'Pirkti dabar' : 'Siųsti pirkimo užklausą';
    return () => {
      state.view = { l };
      if (!l.own) remember(l.id);
      page(`<div class="item"><div class="stack"><div class="galbox"><div class="gal" tabindex="0" role="group" aria-label="Nuotraukos">${l.images.length ? l.images.map((i, k) => `<button type="button" class="pic" data-act="zoom" data-k="${k}"><img src="${esc(i.url)}" alt="${esc(l.title)}, ${k + 1} nuotrauka. Padidinti"></button>`).join('') : `<div class="pic">${art(l.category)}</div>`}</div>${l.images.length > 1 ? `<span class="count" aria-hidden="true">1 / ${l.images.length}</span>` : ''}${l.own ? '' : `<button class="fav" data-act="fav" data-id="${l.id}" data-n="${l.favs ?? 0}" aria-pressed="${l.favorite}" aria-label="${favLabel(l.title, l.favs)}">${icon('heart')}<span class="n">${l.favs || ''}</span></button>`}</div>
        ${l.images.length > 1 ? `<div class="row steps-row">${act('prev', 'Ankstesnė', 'b alt')}${act('next', 'Kita nuotrauka', 'b alt')}</div>` : ''}${l.images.length ? '' : '<p class="mute small">Pardavėjas nuotraukų nepridėjo, todėl rodoma kategorijos iliustracija.</p>'}</div>
        <div class="stack info"><div class="stack" style="gap:6px"><h1>${esc(l.title)}</h1><p class="mute">${esc(l.city)}${CONDITIONS[l.condition] ? ', ' + CONDITIONS[l.condition].toLowerCase() : ''}. Įdėta ${ago(l.createdAt)}</p></div>
        <div class="buy stack"><div class="row sp"><span class="big">${priceOf(l)}</span>${l.status !== 'active' ? `<span class="tag hot">${LISTING_STATUS[l.status]}</span>` : ''}</div>${safePrice(l) && !l.own ? `<p class="small"><b>${eur(safePrice(l))}</b> su pirkėjo apsauga, be siuntimo</p>` : ''}${l.lowestBefore ? `<p><span class="tag ok">Kaina sumažinta</span> <span class="small">Mažiausia kaina per 30 dienų iki sumažinimo: ${eur(l.lowestBefore)}</span></p>` : ''}
        ${bundleText(l.bundle) && !l.own && !contact && others.length ? `<p><span class="tag ok wrap">${bundleText(l.bundle)}</span> <span class="small">Dėkite jo prekes į krepšelį.</span></p>` : ''}${
          l.own
            ? `${l.status === 'removed' && l.removalReason ? `<p><b>Skelbimą pašalino administracija.</b> Motyvas: ${esc(l.removalReason)}</p>${l.appeal ? `<p>${l.appeal.status === 'open' ? 'Apeliacija pateikta, laukiama sprendimo.' : `Apeliacija atmesta. Motyvas: ${esc(l.appeal.resolution)}`}</p>` : act('appeal', 'Pateikti apeliaciją')}` : `${['active', 'hidden'].includes(l.status) ? go('redaguoti/' + l.id, 'Redaguoti', 'b') : ''}${l.status === 'active' && !DEMO ? `<p class="small">Pasidalykite su draugais ar „Facebook“ grupėse: skelbimą pamatys daugiau žmonių.</p>${act('share', 'Dalytis skelbimu', 'b alt')}` : ''}${l.status === 'active' && l.priceCents > 1 ? act('price', 'Sumažinti kainą', 'b alt') : ''}${go('ikelti?kaip=' + l.id, 'Įdėti panašų', 'b alt')}${l.status === 'active' && l.expiresAt ? `<p class="small mute">Galioja iki ${day(l.expiresAt)} Peržiūrų: ${l.views}, įsiminė: ${l.favs ?? 0}.</p>` : ''}${ownBtns(l)}`}`
            : `${l.openOrderId ? go('uzsakymas/' + l.openOrderId, 'Peržiūrėti mano užsakymą', 'b') : contact ? '' : l.status === 'active' ? `${of?.status === 'accepted' ? `<p class="tag ok wrap">Sutarta kaina ${eur(of.amountCents)}, galioja iki ${when(of.expiresAt)}</p>` : of ? `<p>${of.status === 'countered' ? `Pardavėjas siūlo <b>${eur(of.amountCents)}</b>. ` : `Jūsų pasiūlymas ${eur(of.amountCents)} laukia atsakymo. `}${go(of.chat ? 'pokalbis/' + of.chat : 'pasiulymai', of.status === 'countered' ? 'Atsakyti' : 'Atidaryti')}</p>` : ''}${act('buy', buyText)}<div class="row even">${act('to-cart', 'Į krepšelį', 'b alt')}${l.allowOffers && !of && l.priceCents > 1 ? act('offer', 'Siūlyti kainą', 'b alt') : ''}</div>` : ''}
          ${['active', 'reserved'].includes(l.status) ? `<div class="row even">${act('write', 'Rašyti pardavėjui', contact ? 'b' : 'b alt')}${l.hasPhone ? act('phone', 'Rodyti telefoną', 'b alt') : ''}</div>` : ''}${
            contact
              ? '<p class="small mute">Dėl šio skelbimo susisiekite tiesiogiai. Nesiųskite pinigų ar asmens dokumentų nepažįstamam žmogui.</p>'
              : fs.payments
                ? `<details class="small"><summary>Pirkėjo apsauga: pinigai pasiekia pardavėją tik jums gavus prekę</summary><p class="mute">Jei prekė neatvyksta arba neatitinka aprašymo, pinigai grąžinami. Atsiimant vietoje apsauga netaikoma, atsiskaitote su pardavėju.</p></details>${fs.payments.test ? '<p class="small mute">Dabar tai bandomasis režimas, pinigai nejuda.</p>' : ''}`
                : '<p class="small mute">Mokėjimas platformoje neveikia: dėl apmokėjimo susitariate su pardavėju tiesiogiai. Nesiųskite pinigų iš anksto nepažįstamam žmogui.</p>'
          }`
        }</div></div>
        <div class="stack desc"><h2>Aprašymas</h2><p class="pre">${esc(l.description)}</p><dl>${l.sub ? `<dt>Pogrupis</dt><dd>${SUBS[l.category]?.[l.sub] ?? ''}</dd>` : ''}${CONDITIONS[l.condition] ? `<dt>Būklė</dt><dd>${CONDITIONS[l.condition]}</dd>` : ''}${l.multi ? `<dt>Liko</dt><dd>${l.stock} vnt.</dd>` : ''}${attrsFor(
          l.category,
          l.sub,
        )
          .filter(a => l.attrs?.[a.k] != null)
          .map(a => `<dt>${a.label}</dt><dd>${esc(l.attrs[a.k])}</dd>`)
          .join(
            '',
          )}<dt>Miestas</dt><dd>${esc(l.city)}</dd>${contact ? '' : `<dt>Pristatymas</dt><dd>${l.delivery.map(d => DELIVERY[d]).join(', ')}</dd>`}<dt>Įdėta</dt><dd>${day(l.createdAt)}</dd></dl></div>
        <div class="stack seller"><h2>Pardavėjas</h2>${go(l.shopSlug ? 'parduotuve/' + l.shopSlug : 'pardavejas/' + l.sellerId, `${avatar({ name: l.sellerName, avatar: l.sellerAvatar })}<span><b>${esc(l.sellerName)}</b><span class="small mute">${l.rating ? `${stars(l.rating)} ${l.rating} (${l.reviewCount})` : 'Atsiliepimų dar nėra'}</span></span>`, 'who')}<p><span class="tag">${SELLER_TYPES[l.sellerType]}</span></p>
        <p class="small mute">${l.sellerType === 'private' ? 'Perkant iš privataus asmens vartotojų teisės, taikomos perkant iš verslo, paprastai negalioja.' : 'Pardavėjas nurodė, kad yra verslininkas, todėl taikomos vartotojų teisių taisyklės ir 14 dienų sutarties atsisakymo teisė.'}</p>${l.sellerType === 'private' ? '' : `<p class="small">${[l.companyName, l.companyCode && 'kodas ' + l.companyCode, l.businessAddress, l.businessEmail].filter(Boolean).map(esc).join(', ')}</p>`}<p class="small mute">Už prekę ir jos pristatymą atsako pardavėjas, SKELBORA yra tarpininkė.</p>
        ${l.own ? '' : `<div class="row">${DEMO ? '' : act('share', 'Dalytis', 'b alt')}${act('report', 'Pranešti apie skelbimą', 'b alt', `data-listing="${l.id}"`)}${state.me?.role === 'admin' && l.status !== 'removed' ? act('adm-remove', 'Pašalinti skelbimą', 'b red', `data-id="${l.id}"`) : ''}</div>`}</div></div>${others.length ? `<div class="row sp"><div><h2>Kiti šio pardavėjo skelbimai</h2>${bundleText(l.bundle) ? `<span class="tag ok wrap">${bundleText(l.bundle)}</span>` : ''}</div>${go(l.shopSlug ? 'parduotuve/' + l.shopSlug : 'pardavejas/' + l.sellerId, 'Visi')}</div><div class="grid">${others.map(card).join('')}</div>` : ''}${sim.items.length ? `<h2>Panašūs skelbimai</h2><div class="grid">${sim.items.map(card).join('')}</div>` : ''}${!l.own && !l.openOrderId && l.status === 'active' ? `<div class="buybar" hidden><span><b>${priceOf(l)}</b>${safePrice(l) ? `<span class="small mute">${eur(safePrice(l))} su apsauga</span>` : ''}</span>${contact ? act('write', 'Rašyti pardavėjui') : act('buy', buyText)}</div>` : ''}`);
      watchListing();
    };
  },
  async ikelti(_, sp) {
    const from = sp.get('kaip'),
      src = from && (await api('GET', '/listings/' + from)).listing;
    if (src?.own)
      return () => {
        state.view = { files: [], images: [] };
        const { id: _id, ...copy } = src;
        page(listingForm({ ...copy, stock: Math.max(1, copy.stock) }), 'narrow');
        drawPics();
        toast('Duomenys nukopijuoti. Pridėkite naujas nuotraukas.');
      };
    // Siūlomas toks pat pristatymas kaip paskutiniame pardavėjo skelbime.
    const last = (await api('GET', '/listings?mine=1').catch(() => ({ items: [] }))).items.find(
      x => !x.delivery?.includes('contact') && x.delivery?.length,
    );
    const c = sp.get('category'),
      pick = Object.hasOwn(CATEGORIES, c ?? '')
        ? { category: c, sub: Object.hasOwn(SUBS[c] ?? {}, sp.get('sub') ?? '') ? sp.get('sub') : null }
        : {};
    return () => {
      state.view = { files: [], images: [] };
      const d = loadDraft();
      page(
        (d
          ? `<div class="buy row sp"><span>Tęsiate nebaigtą skelbimą. Nuotraukas pridėkite iš naujo.</span>${act('draft-new', 'Pradėti iš naujo', 'b alt')}</div>`
          : '') + listingForm(d ?? { delivery: last?.delivery ?? ['pickup'], city: state.me.city, condition: 'good', ...pick }),
        'narrow',
      );
      state.view.draft = true;
      drawPics();
      if (d) hint(document.querySelector('[data-form=listing]'), true);
    };
  },
  async redaguoti(id) {
    const { listing: l } = await api('GET', '/listings/' + id);
    if (!l.own) throw new Error('Tai ne jūsų skelbimas.');
    return () => {
      state.view = { files: [], images: l.images, id };
      page(listingForm(l), 'narrow');
      drawPics();
    };
  },
};
