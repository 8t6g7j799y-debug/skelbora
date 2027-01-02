// Skelbimas, jo įdėjimas ir redagavimas.
import { BULK_MAX } from '../components/bulk.js';
import { draftSoon, localDraft } from '../components/draft.js';
import { picState } from '../components/pics.js';
import { hint } from '../components/hint.js';
import { kmBetween, placeOf } from '../cities.js';
import { api, features } from '../api.js';
import { art, icon } from '../art.js';
import { drawPics, listingForm } from '../components/listing-form.js';
import { remember } from '../components/recent.js';
import { ago, day, esc, eur, priceOf, stars, when } from '../format.js';
import { CATEGORIES, CONDITIONS, DELIVERY, LISTING_STATUS, MAX_IMAGES, SELLER_TYPES, SUBS, attrsFor, isContact } from '../shared.js';
import { DEMO, state } from '../state.js';
import { act, avatar, card, empty, favLabel, field, pic, replyText, go, page, safePrice, toast, bundleText } from '../ui.js';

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

const promoWait = l => l.promoAt && Date.now() - new Date(l.promoAt) < 7 * 864e5;
/** Skelbimo turinys. preview – peržiūra prieš paskelbiant: be pardavėjo dalies ir kitų skelbimų. */
export function itemView(l, { fs, others = [], sim = { items: [] }, preview = false }) {
  const contact = isContact(l.category, l.sub),
    of = l.offer,
    km = !l.own && !preview && kmBetween(placeOf(state.me?.city), placeOf(l.city)),
    buyText = safePrice(l) || (fs.payments && l.delivery.some(d => d !== 'pickup')) ? 'Pirkti dabar' : 'Siųsti pirkimo užklausą';
  return `<div class="item"><div class="stack"><div class="galbox"><div class="gal" tabindex="0" role="group" aria-label="Nuotraukos">${l.images.length ? l.images.map((i, k) => `<button type="button" class="pic" data-act="zoom" data-k="${k}"><img src="${esc(i.url)}" alt="${esc(l.title)}, ${k + 1} nuotrauka. Padidinti"></button>`).join('') : `<div class="pic">${art(l.category)}</div>`}</div>${l.images.length > 1 ? `<span class="count" aria-hidden="true">1 / ${l.images.length}</span>` : ''}${l.own ? '' : `<button class="fav" data-act="fav" data-id="${l.id}" data-n="${l.favs ?? 0}" aria-pressed="${l.favorite}" aria-label="${favLabel(l.title, l.favs)}">${icon('heart')}<span class="n">${l.favs || ''}</span></button>`}</div>
        ${l.images.length > 1 ? `<div class="row steps-row">${act('prev', 'Ankstesnė', 'b alt')}${act('next', 'Kita nuotrauka', 'b alt')}</div>` : ''}${l.images.length ? '' : '<p class="mute small">Pardavėjas nuotraukų nepridėjo, todėl rodoma kategorijos iliustracija.</p>'}</div>
        <div class="stack info"><div class="stack" style="gap:6px"><h1>${esc(l.title)}</h1><p class="mute">${esc(l.city)}${km ? ` (apie ${km} km nuo jūsų)` : ''}${CONDITIONS[l.condition] ? ', ' + CONDITIONS[l.condition].toLowerCase() : ''}. Įdėta ${ago(l.createdAt)}</p></div>
        <div class="buy stack"><div class="row sp"><span class="big">${priceOf(l)}</span>${l.status !== 'active' ? `<span class="tag hot">${LISTING_STATUS[l.status]}</span>` : ''}</div>${safePrice(l) && !l.own ? `<p class="small"><b>${eur(safePrice(l))}</b> su pirkėjo apsauga, be siuntimo</p>` : ''}${l.lowestBefore ? `<p><span class="tag ok">Kaina sumažinta</span> <span class="small">Mažiausia kaina per 30 dienų iki sumažinimo: ${eur(l.lowestBefore)}</span></p>` : ''}
        ${bundleText(l.bundle) && !l.own && !contact && others.length ? `<p><span class="tag ok wrap">${bundleText(l.bundle)}</span> <span class="small">Dėkite jo prekes į krepšelį.</span></p>` : ''}${
          l.own
            ? `${l.status === 'removed' && l.removalReason ? `<p><b>Skelbimą pašalino administracija.</b> Motyvas: ${esc(l.removalReason)}</p>${l.appeal ? `<p>${l.appeal.status === 'open' ? 'Apeliacija pateikta, laukiama sprendimo.' : `Apeliacija atmesta. Motyvas: ${esc(l.appeal.resolution)}`}</p>` : act('appeal', 'Pateikti apeliaciją')}` : `${['active', 'hidden'].includes(l.status) ? go('redaguoti/' + l.id, 'Redaguoti', 'b') : ''}${l.status === 'active' && !DEMO ? `<p class="small">Pasidalykite su draugais ar „Facebook“ grupėse: skelbimą pamatys daugiau žmonių.</p>${act('share', 'Dalytis skelbimu', 'b alt')}` : ''}${l.status === 'active' && l.priceCents > 1 ? act('price', 'Sumažinti kainą', 'b alt') : ''}${l.status === 'active' && l.priceCents > 1 && l.favs && !contact ? (promoWait(l) ? `<p class="small mute">Įsiminusiems kainą siūlėte ${day(l.promoAt)} Kartoti galėsite po 7 dienų.</p>` : act('promo', `Pasiūlyti įsiminusiems (${l.favs})`, 'b alt')) : ''}${go('ikelti?kaip=' + l.id, 'Įdėti panašų', 'b alt')}${l.status === 'active' && l.expiresAt ? `<p class="small mute">Galioja iki ${day(l.expiresAt)} Peržiūrų: ${l.views}, įsiminė: ${l.favs ?? 0}.</p>` : ''}${ownBtns(l)}`}`
            : `${l.openOrderId ? go('uzsakymas/' + l.openOrderId, 'Peržiūrėti mano užsakymą', 'b') : contact ? '' : l.status === 'active' ? `${of?.status === 'accepted' ? `<p class="tag ok wrap">Sutarta kaina ${eur(of.amountCents)}, galioja iki ${when(of.expiresAt)}</p>` : of ? `<p>${of.status === 'countered' ? `Pardavėjas siūlo <b>${eur(of.amountCents)}</b>, galioja iki ${when(of.expiresAt)}. ` : `Jūsų pasiūlymas ${eur(of.amountCents)} laukia atsakymo. `}${of.status === 'countered' ? '' : go(of.chat ? 'pokalbis/' + of.chat : 'pasiulymai', 'Atidaryti')}</p>${of.status === 'countered' ? `<div class="row even">${act('of', 'Sutinku', 'b', `data-id="${of.id}" data-action="accept"`)}${act('of', 'Nesutinku', 'b alt', `data-id="${of.id}" data-action="decline"`)}</div>` : ''}` : ''}${act('buy', buyText)}<div class="row even">${act('to-cart', 'Į krepšelį', 'b alt')}${l.allowOffers && !of && l.priceCents > 1 ? act('offer', 'Siūlyti kainą', 'b alt') : ''}</div>` : ''}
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
          )}<dt>Miestas</dt><dd>${esc(l.city)}</dd>${contact ? '' : `<dt>Pristatymas</dt><dd>${l.delivery.map(d => DELIVERY[d]).join(', ')}</dd>`}<dt>Įdėta</dt><dd>${day(l.createdAt)}</dd></dl></div>${
          preview
            ? ''
            : `
        <div class="stack seller"><h2>Pardavėjas</h2>${go(l.shopSlug ? 'parduotuve/' + l.shopSlug : 'pardavejas/' + l.sellerId, `${avatar({ name: l.sellerName, avatar: l.sellerAvatar })}<span><b>${esc(l.sellerName)}</b><span class="small mute">${l.rating ? `${stars(l.rating)} ${l.rating} (${l.reviewCount})` : 'Atsiliepimų dar nėra'}</span></span>`, 'who')}${replyText(l.sellerReply) ? `<p class="small">${replyText(l.sellerReply)}</p>` : ''}<p><span class="tag">${SELLER_TYPES[l.sellerType]}</span></p>
        <p class="small mute">${l.sellerType === 'private' ? 'Perkant iš privataus asmens vartotojų teisės, taikomos perkant iš verslo, paprastai negalioja.' : 'Pardavėjas nurodė, kad yra verslininkas, todėl taikomos vartotojų teisių taisyklės ir 14 dienų sutarties atsisakymo teisė.'}</p>${l.sellerType === 'private' ? '' : `<p class="small">${[l.companyName, l.companyCode && 'kodas ' + l.companyCode, l.businessAddress, l.businessEmail].filter(Boolean).map(esc).join(', ')}</p>`}<p class="small mute">Už prekę ir jos pristatymą atsako pardavėjas, SKELBORA yra tarpininkė.</p>
        ${l.own ? '' : `<div class="row">${DEMO ? '' : act('share', 'Dalytis', 'b alt')}${act('report', 'Pranešti apie skelbimą', 'b alt', `data-listing="${l.id}"`)}${state.me?.role === 'admin' && l.status !== 'removed' ? act('adm-remove', 'Pašalinti skelbimą', 'b red', `data-id="${l.id}"`) : ''}</div>`}</div>`
        }</div>${preview ? '' : `${others.length ? `<div class="row sp"><div><h2>Kiti šio pardavėjo skelbimai</h2>${bundleText(l.bundle) ? `<span class="tag ok wrap">${bundleText(l.bundle)}</span>` : ''}</div>${go(l.shopSlug ? 'parduotuve/' + l.shopSlug : 'pardavejas/' + l.sellerId, 'Visi')}</div><div class="grid">${others.map(card).join('')}</div>` : ''}${sim.items.length ? `<h2>Panašūs skelbimai</h2><div class="grid">${sim.items.map(card).join('')}</div>` : ''}${!l.own && !l.openOrderId && l.status === 'active' ? `<div class="buybar" hidden><span><b>${priceOf(l)}</b>${safePrice(l) ? `<span class="small mute">${eur(safePrice(l))} su apsauga</span>` : ''}</span>${contact ? act('write', 'Rašyti pardavėjui') : act('buy', buyText)}</div>` : ''}`}`;
}

export default {
  async skelbimas(id) {
    const [fs, { listing: l }, sim] = await Promise.all([
        features(),
        api('GET', '/listings/' + id),
        api('GET', `/listings/${id}/similar`).catch(() => ({ items: [] })),
      ]),
      more = await api('GET', '/listings?seller=' + l.sellerId).catch(() => ({ items: [] })),
      others = more.items.filter(x => x.id !== l.id).slice(0, 5);
    return () => {
      state.view = { l };
      if (!l.own) remember(l.id);
      page(itemView(l, { fs, others, sim }));
      watchListing();
    };
  },
  async ikelti(_, sp) {
    const from = sp.get('kaip'),
      did = sp.get('juodrastis'),
      src = from && (await api('GET', '/listings/' + from)).listing;
    const start = (l, v = {}) => {
      page(v.top + listingForm(l), 'narrow');
      const { top: _top, ...rest } = v;
      state.view = { ...picState(), ...rest, draft: true };
      drawPics();
      return document.querySelector('[data-form=listing]');
    };
    if (src?.own)
      return () => {
        const { id: _id, ...copy } = src;
        start({ ...copy, stock: Math.max(1, copy.stock) }, { top: '' });
        toast('Duomenys nukopijuoti. Pridėkite naujas nuotraukas.');
      };
    if (did) {
      const { draft: d } = await api('GET', '/drafts/' + encodeURIComponent(did)),
        unsaved = localDraft(did); // paskutinių žodžių serveris galėjo nebegauti
      return () => {
        const l = unsaved ?? d.form,
          el = start(
            { delivery: ['pickup'], ...l },
            {
              ...picState(d.images),
              draftId: did,
              queue: sp.get('eile') === '1',
              top: `<div class="buy row sp"><span>Tęsiate nebaigtą skelbimą.</span><span class="row">${go('juodrasciai', 'Visi juodraščiai')}${act('draft-rm', 'Ištrinti', 'b alt sm', `data-id="${esc(did)}"`)}</span></div>`,
            },
          );
        if (!l.category) hint(el, true);
        if (unsaved) draftSoon(state.view, 0);
      };
    }
    // Siūlomas toks pat pristatymas kaip paskutiniame pardavėjo skelbime.
    const [mine, { items: drafts }] = await Promise.all([
        api('GET', '/listings?mine=1').catch(() => ({ items: [] })),
        api('GET', '/drafts').catch(() => ({ items: [] })),
      ]),
      last = mine.items.find(x => !x.delivery?.includes('contact') && x.delivery?.length),
      d = localDraft();
    const c = sp.get('category'),
      pick = Object.hasOwn(CATEGORIES, c ?? '')
        ? { category: c, sub: Object.hasOwn(SUBS[c] ?? {}, sp.get('sub') ?? '') ? sp.get('sub') : null }
        : {};
    return () => {
      const el = start(d ?? { delivery: last?.delivery ?? ['pickup'], city: state.me.city, condition: 'good', ...pick }, {
        top: drafts.length
          ? `<div class="buy row sp"><span>Turite nebaigtų skelbimų: ${drafts.length}</span><span class="row">${go('ikelti?juodrastis=' + drafts[0].id, `Tęsti${drafts[0].form.title ? ` „${esc(drafts[0].form.title)}“` : ''}`, 'b alt sm')}${drafts.length > 1 ? go('juodrasciai', 'Visi') : ''}</span></div>`
          : `<p class="small mute">Parduodate daug daiktų? ${go('daug', 'Įkelkite kelis iš karto')}</p>`,
      });
      if (d) {
        if (!d.category) hint(el, true);
        draftSoon(state.view, 0);
      }
    };
  },
  async redaguoti(id) {
    const { listing: l } = await api('GET', '/listings/' + id);
    if (!l.own) throw new Error('Tai ne jūsų skelbimas.');
    return () => {
      state.view = { ...picState(l.images), id };
      page(listingForm(l), 'narrow');
      drawPics();
    };
  },
  async juodrasciai() {
    const { items } = await api('GET', '/drafts');
    return () =>
      page(
        `<div class="row sp"><h1>Juodraščiai</h1><div class="row">${go('daug', 'Įkelti kelis', 'b alt')}${go('ikelti', 'Naujas skelbimas', 'b')}</div></div>${
          items.length
            ? `${items.length > 1 ? `<div class="buy row sp"><span>Užbaikite iš eilės: paskelbus vieną, iškart atsidarys kitas.</span>${go(`ikelti?juodrastis=${items.at(-1).id}&eile=1`, 'Pradėti', 'b')}</div>` : ''}<div class="list">${items
                .map(d => {
                  const need = missing(d);
                  return `<div class="li mine">${pic({ image: d.image, category: d.form.category ?? 'kita' })}<div>${go('ikelti?juodrastis=' + d.id, `<b>${esc(d.form.title) || 'Be pavadinimo'}</b>`)}<div class="small">${[d.form.price && `${esc(d.form.price)} €`, CATEGORIES[d.form.category], `nuotraukų: ${d.photos}`].filter(Boolean).join(' · ')}</div><div class="small mute">${need.length ? `Trūksta: ${need.join(', ')}` : 'Galima skelbti'}</div><div class="row acts">${go('ikelti?juodrastis=' + d.id, 'Tęsti', 'b alt sm')}${act('draft-rm', 'Ištrinti', 'b alt sm', `data-id="${d.id}"`)}</div></div></div>`;
                })
                .join('')}</div><p class="small mute">Juodraščius matote tik jūs. Nekeičiami 90 dienų jie ištrinami.</p>`
            : empty('Juodraščių nėra. Pradėtas skelbimas čia išsisaugo pats.', go('ikelti', 'Įdėti skelbimą', 'b'), 'hobis')
        }`,
      );
  },
  async daug() {
    const fs = await features(),
      last = (await api('GET', '/listings?mine=1').catch(() => ({ items: [] }))).items.find(
        x => !x.delivery?.includes('contact') && x.delivery?.length,
      );
    return () => {
      state.view = { groups: [] };
      const on = last?.delivery ?? ['pickup'];
      page(
        `<h1>Keli daiktai iš karto</h1><p>Pasirinkite visas nuotraukas. Suskirstysime jas į daiktus, o jūs patikrinsite. Kiekvienam daiktui bus paruoštas juodraštis.</p><label class="addpic wide">${icon('photo')}<b>Pasirinkti nuotraukas</b><span class="small mute">iki ${BULK_MAX}, vienam daiktui iki ${MAX_IMAGES}</span><input type="file" id="bulk-file" accept="image/*" multiple></label><p id="bulk-say" class="small mute" role="status"></p>
        <form class="stack" data-form="bulk" novalidate><div>${act('bulk-one', 'Kiekviena nuotrauka – atskiras daiktas', 'b alt sm', 'id="bulk-one" hidden')}</div><div id="bulk" class="stack"></div><div id="bulk-more" class="stack" hidden><fieldset><legend>Visiems daiktams</legend>${field('Miestas', 'city', state.me.city, 'maxlength="60"')}${Object.entries(
          DELIVERY,
        )
          .filter(([k]) => k === 'pickup' || !fs.courier || Object.keys(fs.courier.prices[k] ?? {}).length)
          .map(
            ([k, t]) =>
              `<label class="ck"><input type="checkbox" name="delivery" value="${k}"${on.includes(k) ? ' checked' : ''}>${t}</label>`,
          )
          .join('')}</fieldset><p class="err" role="alert"></p><button class="b" id="bulk-go">Išsaugoti</button></div></form>`,
        'narrow',
      );
    };
  },
};
/** Ko dar trūksta, kad juodraštį būtų galima paskelbti. */
const missing = ({ form: f, photos }) =>
  [
    !photos && 'nuotraukų',
    (f.title ?? '').trim().length < 5 && 'pavadinimo',
    (f.description ?? '').trim().length < 10 && 'aprašymo',
    !f.category && 'kategorijos',
    !f.price && 'kainos',
    !f.city && 'miesto',
  ].filter(Boolean);
