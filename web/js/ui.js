// Pasikartojančios sąsajos dalys: mygtukai, laukai, kortelės, dialogai, puslapio rėmas.
import { kmBetween, placeOf } from './cities.js';
import { art, icon } from './art.js';
import { esc, eur, priceOf } from './format.js';
import { CATEGORIES, CONDITIONS, LISTING_STATUS, ORDER_STATUS, isContact, protectionFor, parcelOf, keyFacts } from './shared.js';
import { DEMO, H, root, state } from './state.js';

export const pic = x => `<div class="pic">${x.image ? `<img src="${esc(x.image)}" alt="" loading="lazy">` : art(x.category)}</div>`;

export const go = (p, label, cls = '') => `<a href="${H}${esc(p)}" data-go="${esc(p)}"${cls && ` class="${cls}"`}>${label}</a>`;

export const act = (name, label, cls = 'b', data = '') =>
  `<button type="button" class="${cls}" data-act="${name}" ${data}>${label}</button>`;

export const field = (label, name, value = '', attrs = '') =>
  `<label>${label}<input id="f-${name}" name="${name}" value="${esc(value)}" ${attrs}></label>`;

/** Slaptažodžio laukas su mygtuku jam parodyti: telefone lengva suklysti. */
export const passField = (label, attrs) =>
  `<div class="pass"><label for="f-password">${label}</label><div><input id="f-password" name="password" type="password" required ${attrs}><button type="button" class="b alt" data-act="see-pass" aria-pressed="false" aria-label="Rodyti slaptažodį">Rodyti</button></div></div>`;

/** „Perkant 2 prekes −10 %, 3 ir daugiau −15 %“ */
export const bundleText = b =>
  !b || !(b.two || b.more)
    ? ''
    : b.two === b.more
      ? `Perkant 2 ir daugiau prekių −${b.two} %`
      : `Perkant ${[b.two && `2 prekes −${b.two} %`, `3 ir daugiau −${b.more} %`].filter(Boolean).join(', ')}`;

export const tone = (s, unpaid, direct) =>
  `<span class="tag ${unpaid || ['pending', 'disputed'].includes(s) ? 'hot' : s === 'completed' ? 'ok' : ''}">${unpaid ? 'Laukia apmokėjimo' : direct && s === 'accepted' ? 'Apmokėtas' : ORDER_STATUS[s]}</span>`;

/** Kaina kartu su pirkėjo apsauga arba 0, jei prekė neparduodama per platformą. */
export const safePrice = l => {
  const f = state.feat?.fee,
    cents = l.agreedCents ?? l.priceCents;
  return f && cents > 0 && l.delivery?.some(d => ['locker', 'courier'].includes(d)) && !isContact(l.category, l.sub)
    ? cents + protectionFor(cents, f)
    : 0;
};

export const TEST = '<span class="tag hot">Bandomasis režimas</span>';

export function toast(m) {
  document.querySelector('.toast')?.remove();
  document.body.insertAdjacentHTML('beforeend', `<div class="toast" role="status">${esc(m)}</div>`);
  const t = document.body.lastElementChild;
  setTimeout(() => t.remove(), 4000);
}

/** Langas su laukais: grąžina įvestas reikšmes arba null. */
export function ask(title, body, ok, run) {
  const d = document.createElement('dialog');
  d.innerHTML = `<form class="stack"><h2 tabindex="-1"${/<(input|textarea|select)/.test(body) && !/type="radio"/.test(body) ? '' : ' autofocus'}>${esc(title)}</h2>${body}<p class="err" role="alert"></p><div class="row go"><button class="b">${ok}</button><button type="button" class="b alt" data-close>Uždaryti</button></div></form>`;
  document.body.append(d);
  d.showModal();
  d.addEventListener('close', () => d.remove());
  d.querySelector('[data-close]').onclick = () => d.close();
  d.querySelector('form').onsubmit = async e => {
    e.preventDefault();
    const b = e.submitter ?? d.querySelector('.b');
    b.disabled = true;
    try {
      await run(Object.fromEntries(new FormData(e.target)));
      d.close();
    } catch (x) {
      d.querySelector('.err').textContent = x.message;
      b.disabled = false;
    }
  };
}

export const area = (label, name, min = 0, max = 1000) =>
  `<label>${label}<textarea name="${name}" maxlength="${max}"${min ? ` minlength="${min}" required` : ''}></textarea></label>`;

const REPLY = { hour: 'per valandą', hours: 'per kelias valandas', day: 'per parą', days: 'per kelias dienas' };
/** Kaip greitai pardavėjas paprastai atsako (žr. src/reply.js). */
export const replyText = k => (REPLY[k] ? `Paprastai atsako ${REPLY[k]}` : '');

export const favLabel = (t, n) => `Įsiminti: ${esc(t)}${n ? `, įsiminė ${n}` : ''}`;

/** Kiek km iki prekės, kai ieškoma pagal atstumą. */
const away = l => {
  const km = state.view?.from && kmBetween(state.view.from, placeOf(l.city));
  return km ? `, ${km} km` : '';
};
export const card =
  l => `<article class="card"><a href="${H}skelbimas/${l.id}" data-go="skelbimas/${l.id}">${pic(l)}<span class="t">${esc(l.title)}</span>${keyFacts(l.facts) ? `<span class="facts mute ell">${esc(keyFacts(l.facts))}</span>` : ''}<span class="mute ell">${[CONDITIONS[l.condition], esc(l.city) + away(l)].filter(Boolean).join(' · ')}</span><span class="price">${priceOf(l)}</span>${safePrice(l) ? `<span class="shield">${eur(safePrice(l))} su apsauga ${icon('shield')}</span>` : ''}${l.status !== 'active' ? `<span><span class="tag">${LISTING_STATUS[l.status]}</span></span>` : ''}</a>
  <button class="fav" data-act="fav" data-id="${l.id}" data-n="${l.favs ?? 0}" aria-pressed="${l.favorite}" aria-label="${favLabel(l.title, l.favs)}">${icon('heart')}<span class="n">${l.favs || ''}</span></button></article>`;

/** Gamintojo laukui pasiūlomi jau naudojami pavadinimai (užpildoma tik palietus lauką, žr. app.js). */
export const brandList = a => (['brand', 'make'].includes(a.k) ? ' list="brands" data-brands autocomplete="off"' : '');
/** Paieškos laukas su pasiūlymais. */
export const searchBox = (value = '', attrs = '') =>
  `<span class="sbox"><input name="q" type="search" value="${esc(value)}" placeholder="Ko ieškote?" maxlength="100" autocomplete="off" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="sug" data-suggest ${attrs}></span>`;

export const empty = (t, link = '', c = 'knygos') => `<div class="empty">${art(c)}<p>${t}</p>${link}</div>`;

export function shell(html, cls = '') {
  const n = v => (v ? `<span class="dot">${v > 99 ? '99+' : v}</span>` : ''),
    cur = p => (state.path.split(/[/?]/)[0] === p ? ' aria-current="page"' : '');
  const tab = (p, i, t, badge = '', c = '') => `<a href="${H}${p}" data-go="${p}" class="${c}"${cur(p)}>${icon(i)}${t}${badge}</a>`;
  const sp = new URLSearchParams(state.path.split('?')[1] ?? ''),
    here = state.path.split(/[/?]/)[0],
    cat = (k, i) =>
      `<a href="${H}paieska?category=${k}" data-go="paieska?category=${k}"${here === 'paieska' && sp.get('category') === k ? ' aria-current="page"' : ''}>${i ? icon(k) : ''}${CATEGORIES[k]}</a>`,
    keys = Object.keys(CATEGORIES);
  root.innerHTML = `${DEMO ? DEMO.bar(esc) : ''}<header class="top${['', 'paieska'].includes(here) ? ' wide' : ''}"><div class="w"><a class="logo" href="${H}" data-go=""><svg viewBox="0 0 32 32" aria-hidden="true"><path d="M2 5h28v17H15l-8 7v-7H2z" fill="#ff6a13"/><path d="M8 11h16M8 16h10" stroke="#fff" stroke-width="2.500" stroke-linecap="round"/></svg>SKELBORA</a>
  <form class="find" data-form="search" role="search"><button class="go-find" aria-label="Ieškoti">${icon('search')}</button>${searchBox(here === 'paieska' ? (sp.get('q') ?? '') : '', 'aria-label="Ko ieškote?"')}</form>
  <nav aria-label="Pagrindinis meniu">${go('imones', `${icon('shop')}<span class="txt">Parduotuvės</span>`, 'd')}${state.me ? go('krepselis', `${icon('cart')}<span class="txt">Krepšelis</span>${n(state.unread.cart)}`) + go('megstami', `${icon('heart')}<span class="txt">Įsiminti</span>`) + go('pranesimai', `${icon('bell')}<span class="txt">Pranešimai</span>${n(state.unread.notifications)}`) + go('zinutes', `${icon('chat')}<span class="txt">Žinutės</span>${n(state.unread.messages)}`, 'd') + go('uzsakymai', `${icon('box')}<span class="txt">Užsakymai</span>${n(state.unread.orders)}`, 'd') + go('paskyra', `${icon('user')}<span class="txt">${esc(state.me.name)}</span> ${n(state.unread.admin)}`, 'd') : go('prisijungti', 'Prisijungti')}
  ${go('ikelti', `Įdėti skelbimą`, 'b d')}</nav></div></header>
  <nav class="catbar" aria-label="Kategorijos"><div class="w">${keys
    .slice(0, 8)
    .map(k => cat(k))
    .join(
      '',
    )}<details class="allcats"><summary>Visos kategorijos</summary><div>${keys.map(k => cat(k, true)).join('')}</div></details></div></nav>
  ${state.me && !state.me.emailVerified ? `<div class="note"><div class="w row"><span>Patvirtinkite el. paštą <b>${esc(state.me.email)}</b>. Be to negalėsite skelbti, pirkti ir rašyti.</span>${state.feat?.localMail ? '<a class="b" href="/vietinis-pastas" target="_blank">Atidaryti laiškus</a>' : ''}${act('resend', 'Siųsti laišką dar kartą', 'b alt')}</div></div>` : ''}
  ${state.feat?.staging ? '<div class="note"><div class="w row"><span><b>Bandomoji svetainė.</b> Pinigai nejuda, duomenys gali būti ištrinti.</span></div></div>' : ''}${state.me?.needTerms && !state.path.startsWith('taisykles') ? `<div class="note"><div class="w row"><span><b>Pasikeitė taisyklės.</b> Kad galėtumėte skelbti, pirkti ir rašyti, perskaitykite jas ir patvirtinkite.</span>${go('taisykles', 'Skaityti taisykles', 'b')}</div></div>` : ''}${state.me?.emailBad ? `<div class="note"><div class="w row"><span>Laiškai į <b>${esc(state.me.email)}</b> nepasiekia dėžutės. Pakeiskite el. paštą, kad negautumėte pranešimų per vėlai.</span>${go('sauga', 'Pakeisti', 'b')}</div></div>` : ''}
  <main class="${cls}">${html}</main>
  <footer><div class="w row sp"><span>SKELBORA. Skelbimai Lietuvoje.${state.feat?.company ? `<br><span class="small">${esc([state.feat.company.name, state.feat.company.code && 'kodas ' + state.feat.company.code].filter(Boolean).join(', '))}</span>` : ''}</span><span class="row">${go('kaip-veikia', 'Kaip tai veikia')}${go('kontaktai', 'Kontaktai ir pagalba')}${go('imones', 'Parduotuvės ir ūkininkai')}${go('bandymas', 'Išbandykite ir įvertinkite')}${go('taisykles', 'Taisyklės ir privatumas')}</span></div></footer>
  <nav class="tabs" aria-label="Apatinis meniu">${tab('', 'home', 'Pradžia')}${tab('paieska', 'search', 'Ieškoti')}${tab('ikelti', 'add', 'Parduoti', '', 'add')}${tab('zinutes', 'chat', 'Žinutės', n(state.unread.messages))}${tab('paskyra', 'user', 'Paskyra', n((state.unread.admin ?? 0) + (state.unread.orders ?? 0)))}</nav>`;
  for (const a of root.querySelectorAll('.top nav a')) {
    const l = a.querySelector('.txt');
    if (l) a.setAttribute('aria-label', [l.textContent, a.querySelector('.dot')?.textContent].filter(Boolean).join(' '));
  }
  const on = root.querySelector('.seg [aria-current]');
  if (on) on.parentElement.scrollLeft = on.offsetLeft - on.parentElement.offsetLeft - 40;
  document.querySelectorAll('main img').forEach(i => i.addEventListener('error', () => i.remove(), { once: true }));
}

/** Atnaujina skaičiukus meniu neperpiešiant puslapio. */
export function badges() {
  for (const [p, k] of [
    ['pranesimai', 'notifications'],
    ['zinutes', 'messages'],
    ['uzsakymai', 'orders'],
    ['krepselis', 'cart'],
    ['paskyra', 'admin'],
  ])
    for (const a of root.querySelectorAll(`.top nav a[data-go="${p}"], .tabs a[data-go="${p}"]`)) {
      const v = (state.unread[k] ?? 0) + (p === 'paskyra' && a.closest('.tabs') ? (state.unread.orders ?? 0) : 0);
      a.querySelector('.dot')?.remove();
      if (v) a.insertAdjacentHTML('beforeend', ` <span class="dot">${v > 99 ? '99+' : v}</span>`);
      const l = a.querySelector('.txt');
      if (l) a.setAttribute('aria-label', [l.textContent, v || ''].filter(Boolean).join(' '));
    }
  const all = (state.unread.notifications ?? 0) + (state.unread.messages ?? 0);
  if (all) navigator.setAppBadge?.(all).catch(() => {});
  else navigator.clearAppBadge?.().catch(() => {});
}

/** Mygtukas „Rodyti daugiau“. draw nupiešia vieną įrašą, url – tas pats sąrašas be puslapio numerio. */
export function moreBtn(d, url, draw) {
  state.view.more = { url, draw, page: 1, pages: d.pages };
  return d.pages > 1 ? `<div>${act('more', 'Rodyti daugiau', 'b alt')}</div>` : '';
}

export const page = (html, cls = '') => shell(`<div class="w stack ${cls}">${html}</div>`);

/** Žmogaus nuotrauka arba pirma vardo raidė. */
export const avatar = (u, big = '') =>
  `<span class="ava ${big}" aria-hidden="true">${u.avatar ? `<img src="${esc(u.avatar)}" alt="">` : esc([...String(u.name ?? '?').trim()][0]?.toUpperCase() ?? '?')}</span>`;
/** Nuotraukos prie atsiliepimo. */
export const revPics = list =>
  list?.length
    ? `<div class="revpics">${list.map((f, i) => `<a href="${esc(f.includes(':') ? f : '/uploads/' + f)}" target="_blank" rel="noopener"><img src="${esc(f.includes(':') ? f : '/uploads/' + f)}" alt="Atsiliepimo nuotrauka ${i + 1}" loading="lazy"></a>`).join('')}</div>`
    : '';
export const logo = s => `<span class="logoimg">${s.logo ? `<img src="${esc(s.logo)}" alt="">` : art(s.field)}</span>`;

/** Siuntimo kaina pagal bendrą prekių dydį. null – taip išsiųsti negalima. */
export const shipPrice = (f, delivery, items) =>
  !f.courier || delivery === 'pickup' ? 0 : (f.courier.prices[delivery]?.[parcelOf(items)] ?? null);
/** Paštomatai pagal miestą, savo miestas pirmas. */
export function lockerField(items, city, chosen = '') {
  const near = x => (x === city ? 0 : 1),
    cities = [...new Set(items.map(x => x.city))].sort((a, b) => near(a) - near(b) || a.localeCompare(b, 'lt'));
  return `<label>Paštomatas<select name="lockerId" required><option value="">Pasirinkite</option>${cities
    .map(
      c =>
        `<optgroup label="${esc(c)}">${items
          .filter(x => x.city === c)
          .map(x => `<option value="${esc(x.id)}"${x.id === chosen ? ' selected' : ''}>${esc(x.name)}</option>`)
          .join('')}</optgroup>`,
    )
    .join('')}</select></label>`;
}
export const phoneField = (value, attrs = '') =>
  `<label${attrs}>Telefonas kurjeriui <small>Pardavėjui nerodomas. Į jį ateis paštomato kodas.</small><input name="phone" type="tel" inputmode="tel" autocomplete="tel" maxlength="20" placeholder="+370 612 34567" value="${esc(value ?? '')}"></label>`;
