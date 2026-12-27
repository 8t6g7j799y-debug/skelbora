import { CATEGORIES, CONDITIONS, DELIVERY, SELLER_TYPES, LISTING_STATUS, ORDER_STATUS, REPORT_REASONS, MAX_IMAGES, EVENTS, PAYMENT_STATUS, SUBS, attrsFor, isContact, CONFIRM, OFFER_STATUS, riskOf, parseTable, tableToListings, IMPORT_MAX, IMPORT_COLS, protectionFor } from './shared.js';
import { art, icon } from './art.js';

const DEMO = globalThis.SKELBORA_DEMO, root = document.getElementById('app'), H = DEMO ? '#' : '/';
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const eur = c => c === 0 ? 'Atiduodu' : new Intl.NumberFormat('lt-LT', { style: 'currency', currency: 'EUR', minimumFractionDigits: c % 100 ? 2 : 0 }).format(c / 100);
const when = d => new Intl.DateTimeFormat('lt-LT', { month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(d));
const day = d => new Intl.DateTimeFormat('lt-LT', { year: 'numeric', month: 'long', day: 'numeric' }).format(new Date(d));
const opts = (map, sel, first) => (first ? `<option value="">${first}</option>` : '') + Object.entries(map).map(([k, v]) => `<option value="${k}"${k === sel ? ' selected' : ''}>${v}</option>`).join('');
const priceOf = l => l.category === 'darbas' ? `nuo ${eur(l.priceCents)}/${l.period ?? l.attrs?.period ?? 'mėn.'}` : l.priceCents === 0 && isContact(l.category, l.sub) ? 'Kaina sutartinė' : eur(l.priceCents) + (l.category === 'nt' && l.period ? '/' + l.period : '');
const pic = x => `<div class="pic">${x.image ? `<img src="${esc(x.image)}" alt="" loading="lazy">` : art(x.category)}</div>`;
const stars = n => `<span class="stars" role="img" aria-label="${n} iš 5">${'★'.repeat(Math.round(n))}${'☆'.repeat(5 - Math.round(n))}</span>`;
const go = (p, label, cls = '') => `<a href="${H}${esc(p)}" data-go="${esc(p)}"${cls && ` class="${cls}"`}>${label}</a>`;
const act = (name, label, cls = 'b', data = '') => `<button type="button" class="${cls}" data-act="${name}" ${data}>${label}</button>`;
const field = (label, name, value = '', attrs = '') => `<label>${label}<input id="f-${name}" name="${name}" value="${esc(value)}" ${attrs}></label>`;
const tone = (s, unpaid, direct) => `<span class="tag ${unpaid || ['pending', 'disputed'].includes(s) ? 'hot' : s === 'completed' ? 'ok' : ''}">${unpaid ? 'Laukia apmokėjimo' : direct && s === 'accepted' ? 'Apmokėtas' : ORDER_STATUS[s]}</span>`;

let me = null, unread = { notifications: 0, messages: 0, cart: 0 }, path = '', view = {}, timer, turn = 0, afterLogin = '';
const back = [];
/** Kaina kartu su pirkėjo apsauga arba 0, jei prekė neparduodama per platformą. */
const safePrice = l => { const f = feat?.fee, cents = l.agreedCents ?? l.priceCents; return f && cents > 0 && l.delivery?.some(d => ['locker', 'courier'].includes(d)) && !isContact(l.category, l.sub) ? cents + protectionFor(cents, f) : 0; };
let feat = null; const features = async () => (feat ??= await api('GET', '/features'));
const TEST = '<span class="tag hot">Bandomasis režimas</span>';

async function api(method, url, body, raw) {
  if (DEMO) return DEMO.call(method, url, body);
  let r;
  try {
    r = await fetch('/api' + url, { method, headers: { 'x-skelbora': '1', ...(body && { 'content-type': raw ? body.type : 'application/json' }) }, body: body && (raw ? body : JSON.stringify(body)) });
  } catch { throw new Error('Nepavyko pasiekti serverio. Patikrinkite interneto ryšį.'); }
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(data.error || 'Įvyko klaida.'), { status: r.status, needCode: data.needCode, suspended: data.suspended });
  return data;
}
function toast(m) {
  document.querySelector('.toast')?.remove();
  document.body.insertAdjacentHTML('beforeend', `<div class="toast" role="status">${esc(m)}</div>`);
  const t = document.body.lastElementChild; setTimeout(() => t.remove(), 4000);
}
/** Langas su laukais: grąžina įvestas reikšmes arba null. */
function ask(title, body, ok, run) {
  const d = document.createElement('dialog');
  d.innerHTML = `<form class="stack"><h2>${esc(title)}</h2>${body}<p class="err" role="alert"></p><div class="row"><button class="b">${ok}</button><button type="button" class="b alt" data-close>Uždaryti</button></div></form>`;
  document.body.append(d); d.showModal();
  d.addEventListener('close', () => d.remove());
  d.querySelector('[data-close]').onclick = () => d.close();
  d.querySelector('form').onsubmit = async e => {
    e.preventDefault(); const b = e.submitter ?? d.querySelector('.b'); b.disabled = true;
    try { await run(Object.fromEntries(new FormData(e.target))); d.close(); } catch (x) { d.querySelector('.err').textContent = x.message; b.disabled = false; }
  };
}
const area = (label, name, min = 0, max = 1000) => `<label>${label}<textarea name="${name}" maxlength="${max}"${min ? ` minlength="${min}" required` : ''}></textarea></label>`;

function nav(p, replace) {
  if (DEMO) { if (!replace && path !== p) back.push(path); path = p; return render(); }
  if (replace || p === path) history.replaceState(null, '', '/' + p);
  else { history.replaceState({ y: scrollY }, ''); history.pushState(null, '', '/' + p); }
  path = p; return render();
}
const here = () => location.pathname.slice(1) + location.search;
const needLogin = () => { if (me) return false; afterLogin = path; nav('prisijungti'); return true; };

/* ---------- dalys ---------- */
const favLabel = (t, n) => `Įsiminti: ${esc(t)}${n ? `, įsiminė ${n}` : ''}`;
const card = l => `<article class="card"><a href="${H}skelbimas/${l.id}" data-go="skelbimas/${l.id}">${pic(l)}<span class="price">${priceOf(l)}</span>${safePrice(l) ? `<span class="small mute">${eur(safePrice(l))} su apsauga</span>` : ''}<span class="t">${esc(l.title)}</span><span class="mute small">${esc(l.city)}${CONDITIONS[l.condition] ? ', ' + CONDITIONS[l.condition].toLowerCase() : ''}</span>${l.status !== 'active' ? `<span><span class="tag">${LISTING_STATUS[l.status]}</span></span>` : ''}</a>
  <button class="fav" data-act="fav" data-id="${l.id}" data-n="${l.favs ?? 0}" aria-pressed="${l.favorite}" aria-label="${favLabel(l.title, l.favs)}">${icon('heart')}<span class="n">${l.favs || ''}</span></button></article>`;
const empty = (t, link = '', c = 'knygos') => `<div class="empty">${art(c)}<p>${t}</p>${link}</div>`;
function shell(html, cls = '') {
  const n = v => v ? `<span class="dot">${v > 99 ? '99+' : v}</span>` : '', cur = p => path.split(/[/?]/)[0] === p ? ' aria-current="page"' : '';
  const tab = (p, i, t, badge = '', c = '') => `<a href="${H}${p}" data-go="${p}" class="${c}"${cur(p)}>${icon(i)}${t}${badge}</a>`;
  root.innerHTML = `${DEMO ? DEMO.bar(esc) : ''}<header class="top"><div class="w"><a class="logo" href="${H}" data-go=""><svg viewBox="0 0 32 32" aria-hidden="true"><path d="M2 5h28v17H15l-8 7v-7H2z" fill="#ff6a13"/><path d="M8 11h16M8 16h10" stroke="#fff" stroke-width="2.500" stroke-linecap="round"/></svg>SKELBORA</a>
  <nav aria-label="Pagrindinis meniu">${go('paieska', `${icon('search')}<span class="txt">Skelbimai</span>`)}${go('imones', `${icon('shop')}<span class="txt">Parduotuvės</span>`, 'd')}${me ? go('krepselis', `${icon('cart')}<span class="txt">Krepšelis</span>${n(unread.cart)}`) + go('megstami', `${icon('heart')}<span class="txt">Įsiminti</span>`) + go('pranesimai', `${icon('bell')}<span class="txt">Pranešimai</span>${n(unread.notifications)}`) + go('zinutes', `${icon('chat')}<span class="txt">Žinutės</span>${n(unread.messages)}`, 'd') + go('paskyra', `${icon('user')}<span class="txt">${esc(me.name)}</span>`, 'd') : go('prisijungti', 'Prisijungti')}
  ${go('ikelti', `${icon('plus')}Įdėti skelbimą`, 'b d')}</nav></div></header>
  ${me && !me.emailVerified ? `<div class="note"><div class="w row"><span>Patvirtinkite el. paštą <b>${esc(me.email)}</b>. Be to negalėsite skelbti, pirkti ir rašyti.</span>${feat?.localMail ? '<a class="b" href="/vietinis-pastas" target="_blank">Atidaryti laiškus</a>' : ''}${act('resend', 'Siųsti laišką dar kartą', 'b alt')}</div></div>` : ''}
  <main class="${cls}">${html}</main>
  <footer><div class="w row sp"><span>SKELBORA. Skelbimai Lietuvoje.</span><span class="row">${go('imones', 'Parduotuvės ir ūkininkai')}${go('bandymas', 'Išbandykite ir įvertinkite')}${go('taisykles', 'Taisyklės ir privatumas')}</span></div></footer>
  <nav class="tabs" aria-label="Apatinis meniu">${tab('', 'home', 'Pradžia')}${tab('uzsakymai', 'box', 'Užsakymai')}${tab('ikelti', 'plus', 'Įdėti', '', 'add')}${tab('zinutes', 'chat', 'Žinutės', n(unread.messages))}${tab('paskyra', 'user', 'Paskyra')}</nav>`;
  for (const a of root.querySelectorAll('.top nav a')) { const l = a.querySelector('.txt'); if (l) a.setAttribute('aria-label', [l.textContent, a.querySelector('.dot')?.textContent].filter(Boolean).join(' ')); }
  document.querySelectorAll('main img').forEach(i => i.addEventListener('error', () => i.remove(), { once: true }));
}
const page = (html, cls = '') => shell(`<div class="w stack ${cls}">${html}</div>`);

/* ---------- puslapiai ---------- */
const P = {
  async ''() {
    const [d, mine] = await Promise.all([api('GET', '/listings'), me ? api('GET', '/for-me').catch(() => ({ items: [] })) : { items: [] }]);
    return () => shell(`<section class="hero"><div class="w"><h1>Pirkite ir parduokite Lietuvoje</h1><form class="find" data-form="search" role="search"><input name="q" type="search" aria-label="Ko ieškote?" placeholder="Ko ieškote?" maxlength="100"><button class="b">Ieškoti</button></form></div></section>
      <div class="w stack" style="gap:28px"><nav class="cats" aria-label="Kategorijos">${Object.entries(CATEGORIES).map(([k, v], i) => go('paieska?category=' + k, art(k) + v, i > 10 ? 'far' : '')).join('')}${act('all-cats', `${icon('plus')}Visos`, 'morecats')}</nav>
      ${mine.items.length ? `<div class="stack"><div><h2>Jums</h2><p class="mute small">Pagal įsimintus skelbimus ir sekamas parduotuves</p></div><div class="grid">${mine.items.map(card).join('')}</div></div>` : ''}<div class="row sp"><h2>Naujausi skelbimai</h2>${go('paieska', 'Visi skelbimai')}</div>${d.items.length ? `<div class="grid">${d.items.slice(0, 12).map(card).join('')}</div>` : empty('Skelbimų dar nėra. Įdėkite pirmąjį.', go('ikelti', 'Įdėti skelbimą', 'b'), 'namai')}</div>`, 'home');
  },
  async paieska(_, sp) {
    const d = await api('GET', '/listings?' + sp), g = k => sp.get(k) ?? '';
    return () => { view = { sp, page: 1, pages: d.pages };
      page(`<h1>${SUBS[g('category')]?.[g('sub')] ?? CATEGORIES[g('category')] ?? 'Skelbimai'}</h1><details class="fbox"${innerWidth > 760 ? ' open' : ''}><summary class="b alt">Filtrai</summary><form class="filters" data-form="search">${field('Paieška', 'q', g('q'), 'type="search" placeholder="Ko ieškote?" maxlength="100"')}
        <label>Kategorija<select name="category" id="f-category">${opts(CATEGORIES, g('category'), 'Visos')}</select></label>${SUBS[g('category')] ? `<label>Pogrupis<select name="sub" id="f-sub">${opts(SUBS[g('category')], g('sub'), 'Visi')}</select></label>` : ''}<label>Būklė<select name="condition" id="f-condition">${opts(CONDITIONS, g('condition'), 'Visos')}</select></label>${field('Miestas', 'city', g('city'), 'maxlength="60"')}
        <label>Pristatymas<select name="delivery" id="f-delivery">${opts(DELIVERY, g('delivery'), 'Visi')}</select></label>${field('Kaina nuo, €', 'min', g('min'), 'inputmode="decimal"')}${field('Kaina iki, €', 'max', g('max'), 'inputmode="decimal"')}<label>Rikiuoti<select name="sort" id="f-sort">${opts({ new: 'Naujausi', cheap: 'Pigiausi', dear: 'Brangiausi' }, g('sort'))}</select></label>${attrsFor(g('category'), g('sub')).filter(a => !['reg', 'chip', 'born', 'expiry', 'amount'].includes(a.k)).map(a => a.type === 'num' ? field(a.label + ' nuo', `a_${a.k}_min`, g(`a_${a.k}_min`), 'inputmode="numeric"') + field(a.label + ' iki', `a_${a.k}_max`, g(`a_${a.k}_max`), 'inputmode="numeric"') : a.options ? `<label>${a.label}<select name="a_${a.k}" id="f-a_${a.k}"><option value="">Visi</option>${a.options.map(o => `<option${o === g('a_' + a.k) ? ' selected' : ''}>${o}</option>`).join('')}</select></label>` : field(a.label, 'a_' + a.k, g('a_' + a.k), 'maxlength="60"')).join('')}<button class="b">Rodyti</button></form></details>
        <div class="row sp"><p class="mute" role="status">Rasta: ${d.more ? 'daugiau kaip ' : ''}${d.total}</p>${[...sp.keys()].some(k => !['sort', 'page'].includes(k)) ? act('save-search', 'Pranešti apie naujus', 'b alt') : ''}</div><details class="small"><summary>Kaip rikiuojami skelbimai?</summary><p>Pagal nutylėjimą pirmi rodomi naujausi. Pasirinkę „Pigiausi“ ar „Brangiausi“, rikiuojate pagal kainą. Paieškos žodžiai ir filtrai tik atrenka skelbimus. Mokamo iškėlimo nėra, pardavėjo įvertinimas eiliškumui įtakos neturi. „Panašūs skelbimai“ parenkami iš tos pačios kategorijos pagal pavadinimą ir kainą.</p></details>${d.items.length ? `<div class="grid" id="results">${d.items.map(card).join('')}</div>` : empty('Pagal šiuos filtrus nieko neradome. Pabandykite trumpesnį žodį arba nuimkite dalį filtrų.', go('paieska', 'Išvalyti filtrus', 'b alt'))}
        ${d.pages > 1 ? `<div>${act('more', 'Rodyti daugiau', 'b alt')}</div>` : ''}`); };
  },
  async skelbimas(id) {
    const [fs, { listing: l }, sim] = await Promise.all([features(), api('GET', '/listings/' + id), api('GET', `/listings/${id}/similar`).catch(() => ({ items: [] }))]), contact = isContact(l.category, l.sub), of = l.offer;
    return () => { view = { l };
      page(`<div class="item"><div class="stack"><div class="gal" tabindex="0" role="group" aria-label="Nuotraukos">${l.images.length ? l.images.map((i, k) => `<div class="pic"><img src="${esc(i.url)}" alt="${esc(l.title)}, ${k + 1} nuotrauka"></div>`).join('') : `<div class="pic">${art(l.category)}</div>`}</div>
        ${l.images.length > 1 ? `<div class="row">${act('prev', 'Ankstesnė', 'b alt')}${act('next', 'Kita nuotrauka', 'b alt')}</div>` : ''}${l.images.length ? '' : '<p class="mute small">Pardavėjas nuotraukų nepridėjo, todėl rodoma kategorijos iliustracija.</p>'}</div>
        <div class="stack info"><h1>${esc(l.title)}</h1><div class="buy stack"><div class="row sp"><span class="big">${priceOf(l)}</span>${l.status !== 'active' ? `<span class="tag hot">${LISTING_STATUS[l.status]}</span>` : ''}</div>${safePrice(l) && !l.own ? `<p class="small"><b>${eur(safePrice(l))}</b> su pirkėjo apsauga, be siuntimo</p>` : ''}${l.lowestBefore ? `<p><span class="tag ok">Kaina sumažinta</span> <span class="small">Mažiausia kaina per 30 dienų iki sumažinimo: ${eur(l.lowestBefore)}</span></p>` : ''}
        <dl>${l.sub ? `<dt>Pogrupis</dt><dd>${SUBS[l.category]?.[l.sub] ?? ''}</dd>` : ''}${CONDITIONS[l.condition] ? `<dt>Būklė</dt><dd>${CONDITIONS[l.condition]}</dd>` : ''}${l.multi ? `<dt>Liko</dt><dd>${l.stock} vnt.</dd>` : ''}${attrsFor(l.category, l.sub).filter(a => l.attrs?.[a.k] != null).map(a => `<dt>${a.label}</dt><dd>${esc(l.attrs[a.k])}</dd>`).join('')}<dt>Miestas</dt><dd>${esc(l.city)}</dd>${contact ? '' : `<dt>Pristatymas</dt><dd>${l.delivery.map(d => DELIVERY[d]).join(', ')}</dd>`}<dt>Įdėta</dt><dd>${day(l.createdAt)}</dd></dl>
        ${l.own ? `${l.status === 'removed' && l.removalReason ? `<p><b>Skelbimą pašalino administracija.</b> Motyvas: ${esc(l.removalReason)}</p>${l.appeal ? `<p>${l.appeal.status === 'open' ? 'Apeliacija pateikta, laukiama sprendimo.' : `Apeliacija atmesta. Motyvas: ${esc(l.appeal.resolution)}`}</p>` : act('appeal', 'Pateikti apeliaciją')}` : `${['active', 'hidden'].includes(l.status) ? go('redaguoti/' + l.id, 'Redaguoti', 'b') : ''}${go('ikelti?kaip=' + l.id, 'Įdėti panašų', 'b alt')}${l.status === 'active' && l.expiresAt ? `<p class="small mute">Galioja iki ${day(l.expiresAt)}. Peržiūrų: ${l.views}.</p>` : ''}${ownBtns(l)}`}` : `${l.openOrderId ? go('uzsakymas/' + l.openOrderId, 'Peržiūrėti mano užsakymą', 'b') : contact ? '' : l.status === 'active' ? `${of?.status === 'accepted' ? `<p class="tag ok wrap">Sutarta kaina ${eur(of.amountCents)}, galioja iki ${when(of.expiresAt)}</p>` : of ? `<p>${of.status === 'countered' ? `Pardavėjas siūlo <b>${eur(of.amountCents)}</b>. ` : `Jūsų pasiūlymas ${eur(of.amountCents)} laukia atsakymo. `}${go('pasiulymai', 'Atidaryti')}</p>` : ''}${act('buy', safePrice(l) || (fs.payments && l.delivery.some(d => d !== 'pickup')) ? 'Pirkti dabar' : 'Siųsti pirkimo užklausą')}<div class="row even">${act('to-cart', 'Į krepšelį', 'b alt')}${l.allowOffers && !of && l.priceCents > 1 ? act('offer', 'Siūlyti kainą', 'b alt') : ''}</div>` : ''}
          ${['active', 'reserved'].includes(l.status) ? act('write', 'Rašyti pardavėjui', 'b alt') + (l.hasPhone ? act('phone', 'Rodyti telefoną', 'b alt') : '') : ''}<p class="small mute">${contact ? 'Dėl šio skelbimo susisiekite tiesiogiai. Nesiųskite pinigų ar asmens dokumentų nepažįstamam žmogui.' : fs.payments ? `Pirkėjo apsauga: pinigai pasiekia pardavėją tik jums gavus prekę. Jei ji neatvyksta arba neatitinka aprašymo, pinigai grąžinami. Atsiimant vietoje apsauga netaikoma, atsiskaitote su pardavėju. ${fs.payments.test ? 'Dabar tai bandomasis režimas, pinigai nejuda.' : ''}` : 'Mokėjimas platformoje neveikia: dėl apmokėjimo susitariate su pardavėju tiesiogiai. Nesiųskite pinigų iš anksto nepažįstamam žmogui.'}</p>`}</div>
        <div class="stack" style="gap:6px"><h2>Pardavėjas</h2><p>${l.shopSlug ? go('parduotuve/' + l.shopSlug, esc(l.sellerName)) : go('pardavejas/' + l.sellerId, esc(l.sellerName))} <span class="tag">${SELLER_TYPES[l.sellerType]}</span></p>${l.rating ? `<p>${stars(l.rating)} ${l.rating} (${l.reviewCount})</p>` : '<p class="mute">Atsiliepimų dar nėra</p>'}
        <p class="small mute">${l.sellerType === 'private' ? 'Perkant iš privataus asmens vartotojų teisės, taikomos perkant iš verslo, paprastai negalioja.' : 'Pardavėjas nurodė, kad yra verslininkas, todėl taikomos vartotojų teisių taisyklės ir 14 dienų sutarties atsisakymo teisė.'}</p>${l.sellerType === 'private' ? '' : `<p class="small">${[l.companyName, l.companyCode && 'kodas ' + l.companyCode, l.businessAddress, l.businessEmail].filter(Boolean).map(esc).join(', ')}</p>`}<p class="small mute">Už prekę ir jos pristatymą atsako pardavėjas, SKELBORA yra tarpininkė.</p></div>
        ${l.own ? '' : `<div class="row">${act('report', 'Pranešti apie skelbimą', 'b alt', `data-listing="${l.id}"`)}${me?.role === 'admin' && l.status !== 'removed' ? act('adm-remove', 'Pašalinti skelbimą', 'b red', `data-id="${l.id}"`) : ''}</div>`}</div>
        <div class="stack desc"><h2>Aprašymas</h2><p class="pre">${esc(l.description)}</p></div></div>${sim.items.length ? `<h2>Panašūs skelbimai</h2><div class="grid">${sim.items.map(card).join('')}</div>` : ''}`); };
  },
  async pardavejas(id) {
    const [d, ls] = await Promise.all([api('GET', '/users/' + id), api('GET', '/listings?seller=' + id)]), u = d.user;
    return () => page(`<h1>${esc(u.name)}</h1><p><span class="tag">${SELLER_TYPES[u.sellerType]}</span> ${esc(u.city)}</p>${u.sellerType === 'company' ? `<p>${esc(u.companyName)}, įmonės kodas ${esc(u.companyCode)} <span class="mute">(nurodė pardavėjas, netikrinta)</span></p>` : ''}<p class="mute">Narys nuo ${day(u.createdAt)}</p>${u.away ? '<p><span class="tag">Atostogauja</span> Dalis skelbimų laikinai paslėpta.</p>' : ''}
      <h2>Skelbimai</h2>${ls.items.length ? `<div class="grid">${ls.items.map(card).join('')}</div>` : '<p class="mute">Aktyvių skelbimų nėra.</p>'}
      <h2>Atsiliepimai</h2>${u.rating ? `<p>${stars(u.rating)} ${u.rating} iš 5, atsiliepimų: ${u.reviewCount}</p>` : '<p class="mute">Atsiliepimų dar nėra.</p>'}<div class="list">${d.reviews.map(r => `<div class="li plain"><div>${stars(r.rating)} <b>${esc(r.author)}</b> <span class="mute small">${day(r.createdAt)}</span><p class="pre">${esc(r.body)}</p>${r.reply ? `<p class="mute pre">Pardavėjo atsakymas: ${esc(r.reply)}</p>` : ''}</div>${me?.role === 'admin' ? act('adm-review', 'Paslėpti', 'b red', `data-id="${r.id}"`) : ''}</div>`).join('')}</div>
      ${me?.id === u.id ? '' : `<div class="row">${act('report', 'Pranešti apie naudotoją', 'b alt', `data-user="${u.id}"`)}${act('block', u.blocked ? 'Atblokuoti' : 'Blokuoti', 'b alt', `data-id="${u.id}" data-on="${u.blocked ? '' : 1}"`)}</div>`}`);
  },
  async ikelti(_, sp) {
    const from = sp.get('kaip'), src = from && (await api('GET', '/listings/' + from)).listing; if (src?.own) return () => { view = { files: [], images: [] }; const { id: _id, ...copy } = src; page(listingForm({ ...copy, stock: Math.max(1, copy.stock) }), 'narrow'); drawPics(); toast('Duomenys nukopijuoti. Pridėkite naujas nuotraukas.'); };
    return () => { view = { files: [], images: [] }; page(listingForm({ delivery: ['pickup'], city: me.city, condition: 'good' }), 'narrow'); drawPics(); }; },
  async redaguoti(id) { const { listing: l } = await api('GET', '/listings/' + id); if (!l.own) throw new Error('Tai ne jūsų skelbimas.'); return () => { view = { files: [], images: l.images, id }; page(listingForm(l), 'narrow'); drawPics(); }; },
  async mano() {
    const d = await api('GET', '/listings?mine=1');
    return () => page(`<div class="row sp"><h1>Mano skelbimai</h1><div class="row">${me.sellerType === 'private' ? '' : go('importas', 'Įkelti iš lentelės', 'b alt')}${go('ikelti', 'Įdėti skelbimą', 'b')}</div></div><section class="buy row sp"><div><b>${me.awaySince ? `Atostogaujate nuo ${day(me.awaySince)}` : 'Atostogų režimas'}</b><p class="small">${me.awaySince ? 'Skelbimai laikinai paslėpti.' : 'Išvykstate? Vienu paspaudimu paslėpkite skelbimus, o grįžę vėl juos parodykite.'}</p></div>${act('away', me.awaySince ? 'Grįžau, rodyti skelbimus' : 'Išvykstu', me.awaySince ? 'b' : 'b alt', `data-on="${me.awaySince ? '' : 1}"`)}</section>${d.items.length ? `<div class="list">${d.items.map(l => `<div class="li">${pic(l)}<div>${go('skelbimas/' + l.id, `<b>${esc(l.title)}</b>`)}<div>${eur(l.priceCents)}</div><div class="small mute">Peržiūros: ${l.views ?? 0}, įsiminė: ${l.favs ?? 0}</div></div><span class="tag">${l.away && l.status === 'hidden' ? 'Atostogos' : LISTING_STATUS[l.status]}</span></div>`).join('')}</div>` : empty('Skelbimų dar neturite.', '', 'hobis')}`);
  },
  async balansas() {
    const [f, d] = await Promise.all([features(), api('GET', '/balance')]), z = c => eur(c).replace('Atiduodu', '0 €');
    return () => page(`<h1>Mano pinigai</h1>${f.payments?.test ? `<p>${TEST} Pinigai nejuda.</p>` : f.payments ? '' : '<p>Mokėjimas platformoje šiuo metu neveikia.</p>'}<div class="nums"><div><b>${z(d.held)}</b>laikoma, kol pirkėjas patvirtins</div><div><b>${z(d.released)}</b>pervesta jums</div></div>
      ${d.items.length ? `<div class="list">${d.items.map(x => `<div class="li plain"><div>${go('uzsakymas/' + x.id, `<b>${esc(x.title)}</b>`)}<div class="small mute">${PAYMENT_STATUS[x.status]}, ${when(x.updatedAt)}</div></div><b>${z(x.payoutCents)}</b></div>`).join('')}</div>` : empty('Kai pirkėjas apmokės jūsų prekę, suma atsiras čia.', '', 'kolekcijos')}`, 'narrow');
  },
  async importas() {
    return () => { view = { rows: null };
      if (me.sellerType === 'private') return page(`<h1>Įkelti iš lentelės</h1><p>Tai skirta verslininkams, ūkininkams ir įmonėms. Pardavėjo tipą pakeisite paskyros duomenyse.</p><p>${go('paskyra', 'Atidaryti paskyrą', 'b')}</p>`, 'narrow');
      page(`<h1>Įkelti iš lentelės</h1><p>Vienu kartu galite įkelti iki ${IMPORT_MAX} prekių. Prieš įkeldami pamatysite, ar viskas tinka.</p>
        <ol class="tasks"><li><b>Atsisiųskite pavyzdį</b><p>Atidarykite jį „Excel“ ar kita skaičiuokle. Pirmos eilutės nekeiskite.</p>${act('imp-sample', DEMO ? 'Įrašyti pavyzdį žemiau' : 'Atsisiųsti pavyzdį', 'b alt')}</li><li><b>Surašykite savo prekes</b><p>Papildomoms savybėms, pvz., „Gamintojas“ ar „Dydis“, pridėkite stulpelį tokiu pat pavadinimu kaip skelbimo formoje.</p></li><li><b>Pasirinkite failą arba įklijuokite ląsteles</b></li></ol>
        <form class="stack" data-form="import"><label class="b alt pick">Pasirinkti CSV failą<input type="file" id="imp-file" accept=".csv,.txt,.tsv,text/csv"></label><label>Arba įklijuokite ląsteles kartu su antraštėmis<textarea id="imp-text" name="text" required></textarea></label>
        <label class="ck"><input type="checkbox" name="confirm"><span>Jei lentelėje yra maisto: ${CONFIRM.maistas[0].toLowerCase() + CONFIRM.maistas.slice(1)}</span></label><p class="err" role="alert"></p><div><button class="b">Patikrinti</button></div></form><div id="imp-out" class="stack" role="status"></div>`, 'narrow'); };
  },
  async megstami() { const d = await api('GET', '/listings?fav=1'); return () => page(`<h1>Įsiminti skelbimai</h1>${d.items.length ? `<div class="grid">${d.items.map(card).join('')}</div>` : empty('Paspauskite širdelę prie skelbimo, ir jis atsiras čia.', go('paieska', 'Naršyti skelbimus', 'b'), 'transportas')}`); },
  async zinutes() {
    const d = await api('GET', '/conversations');
    return () => page(`<h1>Žinutės</h1>${d.items.length ? `<div class="list">${d.items.map(c => `<a class="li" href="${H}pokalbis/${c.id}" data-go="pokalbis/${c.id}">${pic(c)}<div><b>${esc(c.otherName)}</b><div class="ell mute small">${esc(c.title)}</div><div class="ell">${c.lastMine ? 'Jūs: ' : ''}${esc(c.last)}</div></div><span class="small ${c.unread ? 'tag hot' : 'mute'}">${c.unread ? 'Nauja' : when(c.lastAt)}</span></a>`).join('')}</div>` : empty('Pokalbių dar nėra. Parašykite pardavėjui iš skelbimo puslapio.', '', 'telefonai')}`, 'narrow');
  },
  async pokalbis(id) {
    const d = await api('GET', '/conversations/' + id); await refreshMe(); // perskaičius sumažėja neperskaitytų skaičius
    return () => { view = { id, last: '' };
      page(`<div><h1>${esc(d.other.name)}</h1><p>${go('skelbimas/' + d.listing.id, esc(d.listing.title))}, ${eur(d.listing.priceCents)}</p></div><div class="chat" id="chat" aria-live="polite"></div><form class="send" data-form="message"><label class="b alt pick" title="Siųsti nuotrauką">${icon('photo')}<span class="sr">Siųsti nuotrauką</span><input type="file" id="chat-file" accept="image/*"></label><textarea name="text" aria-label="Žinutė" placeholder="Rašykite žinutę" required maxlength="2000"></textarea><button class="b">Siųsti</button></form>`, 'narrow');
      drawChat(d.messages); if (!DEMO) timer = setInterval(() => { if (!document.hidden) api('GET', '/conversations/' + id).then(x => view.id === id && drawChat(x.messages)).catch(() => {}); }, 5000); };
  },
  async uzsakymai(_, sp) {
    const side = sp.get('side') === 'seller' ? 'seller' : 'buyer', d = await api('GET', '/orders?side=' + side);
    return () => page(`<h1>Užsakymai</h1><nav class="seg" aria-label="Užsakymų rūšis"><a href="${H}uzsakymai" data-go="uzsakymai"${side === 'buyer' ? ' aria-current="page"' : ''}>Perku</a><a href="${H}uzsakymai?side=seller" data-go="uzsakymai?side=seller"${side === 'seller' ? ' aria-current="page"' : ''}>Parduodu</a></nav>
      ${d.items.length ? `<div class="list">${d.items.map(o => `<a class="li" href="${H}uzsakymas/${o.id}" data-go="uzsakymas/${o.id}">${pic(o)}<div><b>${esc(o.title)}</b><div>${eur(o.priceCents)}${o.quantity > 1 ? `, ${o.quantity} vnt.` : ''}</div><div class="mute small">${side === 'buyer' ? 'Pardavėjas' : 'Pirkėjas'}: ${esc(o.otherName)}</div></div>${tone(o.status, o.unpaid, o.payRequired)}</a>`).join('')}</div>` : empty(side === 'buyer' ? 'Pirkimų dar neturite.' : 'Pirkimo užklausų dar negavote.', side === 'buyer' ? go('paieska', 'Naršyti skelbimus', 'b') : go('ikelti', 'Įdėti skelbimą', 'b'), 'elektronika')}`, 'narrow');
  },
  async uzsakymas(id) {
    const [fs, { order: o }] = await Promise.all([features(), api('GET', '/orders/' + id)]), T = { accept: 'Priimti užsakymą', reject: 'Atmesti', ship: 'Pažymėti išsiųstu', cancel: 'Atšaukti užsakymą', confirm: o.payRequired ? 'Viskas gerai' : 'Patvirtinti, kad gavau', dispute: o.payRequired ? 'Turiu problemą' : 'Pateikti pretenziją' };
    const tip = { 'pending-buyer': 'Laukiame, kol pardavėjas atsakys.', 'pending-seller': 'Pirkėjas laukia jūsų atsakymo.', 'accepted-buyer': o.delivery === 'pickup' ? 'Susitarkite su pardavėju dėl atsiėmimo. Gavę prekę patvirtinkite.' : 'Pardavėjas ruošia siuntą.', 'accepted-seller': o.delivery === 'pickup' ? 'Susitarkite su pirkėju dėl atsiėmimo.' : 'Išsiųskite prekę ir įveskite sekimo kodą.', 'shipped-buyer': 'Gavę prekę patikrinkite ją ir patvirtinkite gavimą.', 'shipped-seller': 'Laukiame, kol pirkėjas patvirtins gavimą.', 'disputed-buyer': 'Pretenziją nagrinėja administracija.', 'disputed-seller': 'Pretenziją nagrinėja administracija.' }[`${o.status}-${o.side}`];
    const w = o.withdrawal, wd = w ? `<section class="buy stack"><h2>Sutarties atsisakymas</h2><p>${w.status === 'settled' ? 'Grąžinimas užbaigtas.' : o.side === 'buyer' ? 'Atsisakymą gavome, patvirtinimas išsiųstas jūsų el. paštu. Susitarkite su pardavėju dėl prekės grąžinimo.' : 'Pirkėjas atsisakė sutarties. Gavę prekę atgal, patvirtinkite.'}</p><p class="small mute">Pateikta ${when(w.createdAt)}. ${esc(w.statement)}</p>${w.status === 'declared' && o.side === 'seller' ? `<p class="small">${o.status === 'completed' ? 'Pinigus pirkėjui turite grąžinti patys, tada patvirtinkite.' : 'Patvirtinus, platformoje laikomi pinigai grąžinami pirkėjui.'}</p><div>${act('wd-settle', 'Prekė ir pinigai grąžinti')}</div>` : ''}</section>`
      : o.canWithdraw?.open ? `<section class="buy stack"><h2>Persigalvojote?</h2><p>Pirkote iš verslininko, todėl sutarties galite atsisakyti be priežasties per 14 dienų nuo prekės gavimo.${o.canWithdraw.until ? ` Paskutinė diena – ${day(new Date(o.canWithdraw.until) - 1000)}` : ''} Kai kurioms prekėms, pvz., greitai gendančioms ar pagamintoms pagal užsakymą, įstatymas numato išimtis.</p><div>${act('withdraw', 'Atsisakyti sutarties čia', 'b alt')}</div></section>` : '';
    const pay = o.payment, live = o.status === 'accepted', auto = o.autoShip && o.side === 'seller' && live && !o.unpaid;
    const till = d => day(new Date(d) - 1000), done = o.completeBy && o.status === 'shipped' && !o.withdrawn;
    const problem = o.payRequired && o.status === 'disputed' && (o.returnState === 'sent' ? (o.side === 'buyer' ? 'Kai pardavėjas gaus prekę atgal, pinigai bus grąžinti.' : 'Prekė keliauja atgal. Gavę ją patvirtinkite, tada pinigai grįš pirkėjui.') : o.returnState ? (o.side === 'buyer' ? 'Pardavėjas prašo grąžinti prekę. Grąžinimo siuntą apmokate jūs. Išsiuntę įveskite sekimo kodą.' : 'Laukiame, kol pirkėjas išsiųs prekę atgal.') : o.side === 'buyer' ? 'Pardavėjas turi pasiūlyti sprendimą. Jei nesutarsite, spręs administracija.' : 'Pirkėjas pranešė apie problemą. Paprašykite grąžinti prekę arba grąžinkite pinigus be prekės. Nesutarus spręs administracija.');
    const hint = problem ? problem : live && o.payRequired && o.unpaid ? (o.side === 'buyer' ? `Prekė rezervuota jums. Apmokėkite${o.payBy ? ` iki ${when(o.payBy)}, kitaip pirkimas bus atšauktas` : ', kad pardavėjas galėtų išsiųsti'}.` : 'Laukiame, kol pirkėjas apmokės. Iki tol prekės nesiųskite.') : done ? (o.side === 'buyer' ? `Patikrinkite prekę iki ${when(o.completeBy)}. Jei iki tol nieko nepranešite, pinigai bus pervesti pardavėjui.` : `Pinigus gausite pirkėjui patvirtinus, bet ne vėliau kaip ${when(o.completeBy)}, jei jis nepraneš apie problemą.`) : live && o.shipBy && o.side === 'buyer' ? `Apmokėta. Pardavėjas turi išsiųsti iki ${till(o.shipBy)}, kitaip pinigai bus grąžinti.` : auto && !o.shipment ? 'Apmokėta. Sukurkite siuntą ir atsispausdinkite etiketę.' : auto ? 'Priklijuokite etiketę, atiduokite siuntą ir pažymėkite išsiuntę.' : tip;
    const buttons = [live && o.payRequired && o.unpaid && o.side === 'buyer' ? act('pay', `Apmokėti ${eur(o.priceCents + o.shippingCents + (o.protectionCents ?? 0))}`) : '', auto && !o.shipment ? act('shipment', 'Sukurti siuntą') : '', o.shipment && o.side === 'seller' && !DEMO ? `<a class="b alt" href="/api/orders/${o.id}/label" target="_blank" rel="noopener">Atidaryti etiketę</a>` : '',
      ...(o.issue ?? []).map(a => act('issue', { ask_return: 'Prašyti grąžinti prekę', refund: 'Grąžinti pinigus be prekės', return_sent: 'Išsiunčiau atgal', return_ok: 'Gavau atgal, grąžinti pinigus' }[a], a === 'refund' ? 'b alt' : 'b', `data-action="${a}"`)),
      live && o.shipBy && !o.shipment && o.side === 'seller' && !o.extendState ? act('extend', 'Prašyti daugiau laiko', 'b alt') : '',
      ...o.actions.filter(a => !(a === 'ship' && auto && !o.shipment)).map(a => act('order', T[a], ['reject', 'cancel', 'dispute'].includes(a) ? 'b red' : 'b', `data-action="${a}"`)), fs.courier?.test && o.shipment && o.status === 'shipped' && o.shipment.status !== 'delivered' ? act('sim-ship', 'Bandymas: kitas siuntos etapas', 'b alt') : ''].filter(Boolean);
    return () => { view = { o };
      page(`<div class="row sp"><h1>${esc(o.title)}</h1>${tone(o.status, o.unpaid, o.payRequired)}</div><div class="buy stack"><span class="big">${eur(o.priceCents)}</span>${o.shippingCents || o.protectionCents ? `<p>${[o.protectionCents && `pirkėjo apsauga ${eur(o.protectionCents)}`, o.shippingCents && `siuntimas ${eur(o.shippingCents)}`].filter(Boolean).join(', ')}${o.side === 'seller' ? ' (moka pirkėjas)' : ''}</p>` : ''}${hint ? `<p><b>${hint}</b></p>` : ''}${live && o.shipBy && o.side === 'seller' ? `<p>Išsiųskite iki ${till(o.shipBy)} Vėluojant užsakymas atšaukiamas, o pinigai grąžinami pirkėjui.</p>` : ''}${live && o.extendState === 'asked' ? (o.side === 'buyer' ? `<div class="stack"><p>Pardavėjas prašo dar ${o.extendDays} darbo dienų.</p><div class="row">${act('extend-answer', 'Sutinku palaukti', 'b', 'data-ok="1"')}${act('extend-answer', 'Nesutinku', 'b alt')}</div></div>` : '<p>Laukiame, ar pirkėjas sutiks palaukti.</p>') : ''}${pay ? `<p>${PAYMENT_STATUS[pay.status]}: ${eur(pay.amountCents)}${pay.payoutCents != null && ['paid', 'release_pending', 'released'].includes(pay.status) ? `. Jums tenka ${eur(pay.payoutCents)}${pay.feeCents ? `` : ''}` : ''}</p>` : ''}${o.payRequired && fs.payments?.test ? `<p>${TEST} Pinigai nejuda.</p>` : ''}${buttons.length ? `<div class="row">${buttons.join('')}</div>` : ''}</div>
      <dl><dt>${o.side === 'buyer' ? 'Pardavėjas' : 'Pirkėjas'}</dt><dd>${go('pardavejas/' + o.otherId, esc(o.otherName))}</dd>${o.quantity > 1 ? `<dt>Kiekis</dt><dd>${o.quantity} vnt.</dd>` : ''}${o.otherPhone ? `<dt>Telefonas</dt><dd>${esc(o.otherPhone)}</dd>` : ''}<dt>Pristatymas</dt><dd>${DELIVERY[o.delivery]}</dd>${o.address ? `<dt>Adresas</dt><dd>${esc(o.address)}</dd>` : ''}${o.note ? `<dt>Pastaba</dt><dd class="pre">${esc(o.note)}</dd>` : ''}${o.carrier ? `<dt>Vežėjas</dt><dd>${esc(o.carrier)}</dd><dt>Sekimo kodas</dt><dd>${esc(o.tracking)} ${o.shipment ? '' : '<span class="mute small">(įvedė pardavėjas, netikrinta)</span>'}</dd>` : o.shipment ? `<dt>Sekimo kodas</dt><dd>${esc(o.shipment.tracking)}</dd>` : ''}</dl>
      ${o.items?.length > 1 ? '' : `<p>${go('skelbimas/' + o.listingId, 'Atidaryti skelbimą')}</p>`}${o.items?.length > 1 ? `<h2>Prekės</h2><div class="list">${o.items.map(i => `<div class="li plain">${go('skelbimas/' + i.listingId, `<b>${esc(i.title)}</b>`)}<span>${i.quantity} × ${eur(i.unitCents)}</span></div>`).join('')}</div>` : ''}${wd}<h2>Eiga</h2><ol class="steps">${o.events.map(e => `<li><b>${EVENTS[e.status]}</b> <span class="mute small">${when(e.createdAt)}, ${esc(e.actor)}</span>${e.detail ? `<p class="pre">${esc(e.detail)}</p>` : ''}</li>`).join('')}</ol>
      ${o.review ? `<h2>Atsiliepimas</h2><p>${stars(o.review.rating)}</p><p class="pre">${esc(o.review.body)}</p>${o.review.reply ? `<p class="mute pre">Pardavėjo atsakymas: ${esc(o.review.reply)}</p>` : o.side === 'seller' ? `<div>${act('reply', 'Atsakyti', 'b alt', `data-id="${o.review.id}"`)}</div>` : ''}` : o.status === 'completed' && o.side === 'buyer' ? `<h2>Kaip sekėsi?</h2><form class="stack" data-form="review"><fieldset><legend>Įvertinimas</legend><div class="rate">${[1, 2, 3, 4, 5].map(n => `<label>${n}<input type="radio" name="rating" value="${n}" required></label>`).join('')}</div></fieldset><label>Atsiliepimas <small>Nebūtina</small><textarea name="text" maxlength="1000"></textarea></label><p class="err" role="alert"></p><div><button class="b">Paskelbti atsiliepimą</button></div></form>` : ''}`, 'narrow'); };
  },
  async 'bandomasis-mokejimas'(id) {
    const p = await api('GET', '/sandbox/payments/' + id);
    return () => { view = { payId: id }; page(`<h1>Bandomasis mokėjimas</h1><p>${TEST}</p><p>Čia vėliau atsidarys tikro mokėjimų partnerio langas. Dabar pinigai nejuda, banko ar kortelės duomenų neprašoma.</p><div class="buy stack"><p>${esc(p.title)}</p><span class="big">${eur(p.amountCents)}</span>${p.status === 'created' ? `<div class="row">${act('sim-pay', 'Imituoti sėkmingą', 'b', 'data-ok="1"')}${act('sim-pay', 'Imituoti nesėkmingą', 'b alt')}</div>` : `<p><b>${PAYMENT_STATUS[p.status]}</b></p>`}</div><p>${go('uzsakymas/' + p.orderId, 'Grįžti į užsakymą')}</p>`, 'narrow'); };
  },
  async statistika() {
    const d = await api('GET', '/stats'), t = d.totals, max = Math.max(4, ...d.days.map(x => x.views)), top = Math.ceil(max / 4) * 4, dd = x => new Intl.DateTimeFormat('lt-LT', { month: 'long', day: 'numeric', timeZone: 'UTC' }).format(new Date(x));
    return () => { page(`<h1>Pardavėjo statistika</h1><p class="mute">Paskutinės 30 dienų</p><div class="nums">${[[t.active, 'aktyvūs skelbimai'], [t.views, 'peržiūros'], [t.chats, 'pokalbiai'], [t.orders, 'pirkimo užklausos'], [t.sold, 'parduota'], [t.soldCents ? eur(t.soldCents) : '0 €', 'pardavimų suma']].map(([n, x]) => `<div><b>${n}</b>${x}</div>`).join('')}</div>
      <h2>Peržiūros per dieną</h2><div class="chart" role="img" aria-label="Peržiūros per dieną. Iš viso ${t.views}. Tikslūs skaičiai lentelėje žemiau."><div class="ax"><span>${top}</span><span>${top / 2}</span><span>0</span></div><div class="bars">${d.days.map(x => `<i data-tip="${dd(x.day)}: ${x.views}"><b style="height:${x.views / top * 100}%"></b></i>`).join('')}</div><div class="xs"><span>${dd(d.days[0].day)}</span><span>${dd(d.days.at(-1).day)}</span></div><output class="tip" hidden></output></div>
      <details><summary>Rodyti lentelę</summary><table><thead><tr><th>Diena</th><th>Peržiūros</th></tr></thead><tbody>${d.days.map(x => `<tr><td>${dd(x.day)}</td><td>${x.views}</td></tr>`).join('')}</tbody></table></details>
      <h2>Labiausiai žiūrimi</h2><div class="list">${d.top.map(l => `<div class="li plain">${go('skelbimas/' + l.id, `<b>${esc(l.title)}</b>`)}<span class="mute small">Peržiūros: ${l.views}, įsiminė: ${l.favs}, užklausos: ${l.orders}</span></div>`).join('') || '<p class="mute">Peržiūrų dar nėra.</p>'}</div>`); };
  },
  async krepselis() {
    const [f, d] = await Promise.all([features(), api('GET', '/cart')]), lockers = f.courier ? (await api('GET', '/lockers')).items : [], groups = Object.groupBy ? Object.groupBy(d.items, x => x.sellerId) : d.items.reduce((a, x) => ((a[x.sellerId] ??= []).push(x), a), {});
    return () => { view = { cart: d.items, f };
      page(`<h1>Krepšelis</h1>${d.items.length ? `<p>Vieno pardavėjo prekės tuo pačiu pristatymo būdu keliauja viena siunta. ${f.payments ? 'Siunčiamas prekes perkate iškart, kiekvienam pardavėjui apmokate atskirai per 60 minučių. Atsiimant vietoje pardavėjui siunčiama užklausa.' : 'Kiekvienam pardavėjui siunčiama atskira užklausa.'}</p><form class="stack" data-form="checkout">${Object.values(groups).map(g => `<section class="buy stack"><h2>${go('pardavejas/' + g[0].sellerId, esc(g[0].sellerName))}</h2>${g.map(x => `<fieldset class="citem" data-id="${x.id}"${x.available ? '' : ' disabled'}>${pic(x)}<div class="stack" style="gap:8px"><div>${go('skelbimas/' + x.id, `<b>${esc(x.title)}</b>`)}<div>${eur(x.agreedCents ?? x.priceCents)}${x.agreedCents ? ' (sutarta kaina)' : ''}</div></div>
        ${x.available ? `<div class="two"><label>Pristatymas<select name="d" data-cart>${opts(Object.fromEntries(x.delivery.map(k => [k, DELIVERY[k] + (f.courier && k !== 'pickup' ? `, ${eur(f.courier.prices[k])}` : '')])))}</select></label>${x.multi && !x.agreedCents ? `<label>Kiekis<input name="q" type="number" min="1" max="${Math.min(999, x.stock)}" value="${x.quantity}" data-cart required></label>` : ''}</div>` : '<p class="err">Prekės nebėra arba neužtenka kiekio.</p>'}</div>${act('rm-cart', 'Pašalinti', 'b alt', `data-id="${x.id}"`)}</fieldset>`).join('')}</section>`).join('')}
        ${lockers.length ? `<label id="c-locker" hidden>Paštomatas<select name="lockerId"><option value="">Pasirinkite</option>${lockers.map(x => `<option value="${esc(x.id)}">${esc(x.name)}</option>`).join('')}</select></label>` : ''}<label id="c-addr" hidden><span>Pristatymo adresas${lockers.length ? '' : ' arba paštomatas'}</span><small>Pardavėjas matys tik po ${f.payments ? 'apmokėjimo' : 'užsakymo priėmimo'}</small><input name="address" maxlength="200" minlength="5"></label>
        <p class="big" id="c-sum" role="status"></p>${f.payments?.test ? `<p>${TEST} Pinigai nejuda.</p>` : ''}<p class="err" role="alert"></p><div><button class="b">${f.payments ? 'Pirkti' : 'Siųsti užklausas'}</button></div></form>` : empty('Krepšelis tuščias.', go('paieska', 'Naršyti skelbimus', 'b'), 'kita')}`, 'narrow'); if (d.items.length) cartSum(); };
  },
  async pasiulymai(_, sp) {
    const side = sp.get('side') === 'seller' ? 'seller' : 'buyer', d = await api('GET', '/offers?side=' + side), N = { accept: 'Priimti', counter: 'Siūlyti kitą', decline: 'Atmesti', withdraw: 'Atsiimti' };
    return () => page(`<h1>Kainos pasiūlymai</h1><nav class="seg" aria-label="Pasiūlymų rūšis"><a href="${H}pasiulymai" data-go="pasiulymai"${side === 'buyer' ? ' aria-current="page"' : ''}>Mano</a><a href="${H}pasiulymai?side=seller" data-go="pasiulymai?side=seller"${side === 'seller' ? ' aria-current="page"' : ''}>Gauti</a></nav>${d.items.length ? `<div class="list">${d.items.map(o => `<div class="li offer">${pic(o)}<div>${go('skelbimas/' + o.listingId, `<b>${esc(o.title)}</b>`)}<div><b>${eur(o.amountCents)}</b> <span class="mute">iš ${eur(o.priceCents)}</span></div><div class="small mute">${esc(o.otherName)}. ${OFFER_STATUS[o.status]}${['pending', 'countered', 'accepted'].includes(o.status) ? ` iki ${when(o.expiresAt)}` : ''}</div></div><div class="row">${o.status === 'accepted' && side === 'buyer' ? go('skelbimas/' + o.listingId, 'Pirkti', 'b') : ''}${o.actions.map(a => act('of', N[a], a === 'accept' ? 'b' : 'b alt', `data-id="${o.id}" data-action="${a}"`)).join('')}</div></div>`).join('')}</div>` : empty(side === 'buyer' ? 'Dar nesiūlėte savo kainos.' : 'Pasiūlymų dar negavote.', '', 'verslui')}`, 'narrow');
  },
  async imones(_, sp) {
    const d = await api('GET', '/shops?' + sp), g = k => sp.get(k) ?? '';
    return () => page(`<h1>Parduotuvės, įmonės ir ūkininkai</h1><form class="filters shopf" data-form="shops">${field('Pavadinimas', 'q', g('q'), 'type="search" maxlength="60"')}${field('Miestas', 'city', g('city'), 'maxlength="60"')}<label>Sritis<select name="field" id="f-field">${opts(CATEGORIES, g('field'), 'Visos')}</select></label><label>Pardavėjas<select name="type" id="f-type">${opts({ company: 'Įmonės', farmer: 'Ūkininkai', self_employed: 'Individuali veikla' }, g('type'), 'Visi')}</select></label><button class="b">Rodyti</button></form>
      ${d.items.length ? `<div class="shops">${d.items.map(s => `<a href="${H}parduotuve/${s.slug}" data-go="parduotuve/${s.slug}">${logo(s)}<div><b>${esc(s.name)}</b><div class="small">${SELLER_TYPES[s.sellerType]}, ${esc(s.city) || 'Lietuva'}</div><div class="small mute">${CATEGORIES[s.field]}. Skelbimų: ${s.listings}${s.rating ? `. Įvertinimas ${s.rating}` : ''}</div></div></a>`).join('')}</div>` : empty('Parduotuvių nerasta.', go('mano-parduotuve', 'Sukurti savo parduotuvę', 'b'), 'verslui')}${d.pages > d.page ? `<p>${go('imones?' + new URLSearchParams({ ...Object.fromEntries(sp), page: d.page + 1 }), 'Kitas puslapis')}</p>` : ''}`);
  },
  async parduotuve(slug) {
    const { shop: s } = await api('GET', '/shops/' + encodeURIComponent(slug)), [ls, u] = await Promise.all([api('GET', '/listings?seller=' + s.id), api('GET', '/users/' + s.id)]);
    return () => page(`<div class="shead">${logo(s)}<div class="stack" style="gap:8px"><h1>${esc(s.name)}</h1><p><span class="tag">${SELLER_TYPES[s.sellerType]}</span> ${esc(s.city)}. Sekėjų: ${s.followers}</p>${s.companyName ? `<p class="small mute">${esc(s.companyName)}, įmonės kodas ${esc(s.companyCode)} (nurodė pardavėjas, netikrinta)</p>` : ''}<div class="row">${s.own ? go('mano-parduotuve', 'Redaguoti', 'b') : act('follow', s.following ? 'Nebesekti' : 'Sekti', s.following ? 'b alt' : 'b', `data-id="${s.id}" data-on="${s.following ? '' : 1}"`)}${go('pardavejas/' + s.id, 'Pardavėjo profilis', 'b alt')}</div></div></div>
      <p class="pre">${esc(s.about)}</p>${s.website ? `<p><a href="${esc(s.website)}" target="_blank" rel="nofollow ugc noopener">${esc(s.website.replace(/^https?:\/\/|\/$/g, ''))}</a></p>` : ''}<h2>Prekės</h2>${ls.items.length ? `<div class="grid">${ls.items.map(card).join('')}</div>` : '<p class="mute">Aktyvių skelbimų nėra.</p>'}<h2>Atsiliepimai</h2>${u.user.rating ? `<p>${stars(u.user.rating)} ${u.user.rating} iš 5 (${u.user.reviewCount})</p>` : '<p class="mute">Atsiliepimų dar nėra.</p>'}`);
  },
  async 'mano-parduotuve'() {
    const { shop: s } = await api('GET', '/me/shop');
    return () => page(`<h1>${s ? 'Mano parduotuvė' : 'Sukurkite parduotuvę'}</h1><p>${s ? go('parduotuve/' + s.slug, 'Peržiūrėti viešą puslapį') : 'Viešas puslapis su jūsų prekėmis, aprašymu ir logotipu. Pirkėjai galės jį sekti.'}</p>${s ? `<div class="row">${logo(s)}<label class="b alt pick">Keisti logotipą<input type="file" id="logo-file" accept="image/*"></label></div>` : ''}<form class="stack" data-form="shop">${field('Pavadinimas', 'name', s?.name, 'required minlength="2" maxlength="60"')}<label>Pagrindinė sritis<select name="field" id="f-field" required>${opts(CATEGORIES, s?.field, 'Pasirinkite')}</select></label><label>Aprašymas <small>Bent 20 simbolių</small><textarea name="about" id="f-about" required minlength="20" maxlength="2000">${esc(s?.about)}</textarea></label>${field('Svetainė <small>Nebūtina</small>', 'website', s?.website, 'maxlength="200" inputmode="url"')}<p class="err" role="alert"></p><div><button class="b">${s ? 'Išsaugoti' : 'Sukurti parduotuvę'}</button></div></form><p class="small mute">Įmonė, ūkininkas ar individuali veikla: pardavėjo tipą nurodykite ${go('paskyra', 'paskyroje')}.</p>`, 'narrow');
  },
  async pranesimai() {
    const d = await api('GET', '/notifications'); if (unread.notifications) { await api('POST', '/notifications/read', {}); unread.notifications = 0; }
    return () => page(`<h1>Pranešimai</h1>${d.items.length ? `<div class="list">${d.items.map(n => `<${n.link ? `a href="${H}${esc(n.link)}" data-go="${esc(n.link)}"` : 'div'} class="li plain"><span>${n.read ? esc(n.body) : `<b>${esc(n.body)}</b>`}</span><span class="mute small">${when(n.createdAt)}</span></${n.link ? 'a' : 'div'}>`).join('')}</div>` : empty('Pranešimų nėra.', '', 'sodas')}`, 'narrow');
  },
  async paskyra() {
    return () => page(`<div class="row sp"><h1>${esc(me.name)}</h1>${DEMO ? '' : act('logout', 'Atsijungti', 'b alt')}</div><nav class="list" aria-label="Paskyros skyriai">${[['mano', 'Mano skelbimai'], ['balansas', 'Mano pinigai'], ['statistika', 'Pardavėjo statistika'], ['uzsakymai', 'Perku'], ['uzsakymai?side=seller', 'Parduodu'], ['pasiulymai', 'Kainos pasiūlymai'], ['mano-parduotuve', 'Mano parduotuvė'], ['megstami', 'Įsiminti skelbimai'], ['paieskos', 'Išsaugotos paieškos'], ['pranesimai', 'Pranešimai'], ['pardavejas/' + me.id, 'Mano viešas profilis'], ['sauga', DEMO ? 'Užblokuoti naudotojai' : 'Prisijungimas ir sauga'], ...(me.role === 'admin' ? [['admin', 'Administravimas']] : [])].map(([p, t]) => go(p, `<b>${t}</b>`, 'li plain')).join('')}</nav>
      <h2>Mano duomenys</h2><form class="stack" data-form="profile">${profileFields(me)}<label class="ck"><input type="checkbox" name="emailNotify"${me.emailNotify ? ' checked' : ''}><span>Siųsti man laiškus apie užsakymus ir žinutes</span></label><p class="err" role="alert"></p><div><button class="b">Išsaugoti</button></div></form>
      ${DEMO ? '' : `<h2>Privatumas</h2><div class="row"><a class="b alt" href="/api/me/export" download>Atsisiųsti mano duomenis</a>${act('close', 'Uždaryti paskyrą', 'b red')}</div>`}`, 'narrow');
  },
  async sauga() {
    const b = await api('GET', '/blocks');
    return () => page(`<h1>${DEMO ? 'Užblokuoti naudotojai' : 'Prisijungimas ir sauga'}</h1>${DEMO ? '' : `<h2>Dviejų žingsnių prisijungimas</h2>${me.twoFactor ? `<p><span class="tag ok">Įjungta</span> Prisijungiant prašoma kodo iš programėlės.</p><div>${act('2fa-off', 'Išjungti', 'b red')}</div>` : `<p>Net sužinojęs slaptažodį, kitas žmogus be jūsų telefono neprisijungs. Reikės autentifikavimo programėlės.</p><div>${act('2fa-on', 'Įjungti')}</div>`}
      <h2>El. paštas</h2><p>${esc(me.email)}</p><div>${act('email', 'Pakeisti el. paštą', 'b alt')}</div>
      <h2>Slaptažodis</h2><form class="stack" data-form="password">${field('Dabartinis slaptažodis', 'current', '', 'type="password" autocomplete="current-password" required')}${field('Naujas slaptažodis <small>Bent 10 simbolių</small>', 'password', '', 'type="password" autocomplete="new-password" minlength="10" required')}<p class="err" role="alert"></p><div><button class="b alt">Pakeisti slaptažodį</button></div></form><h2>Užblokuoti naudotojai</h2>`}<div class="list">${b.items.map(u => `<div class="li plain"><b>${esc(u.name)}</b>${act('block', 'Atblokuoti', 'b alt', `data-id="${u.id}" data-on=""`)}</div>`).join('') || '<p class="mute">Nieko neužblokavote. Blokuoti galima naudotojo profilyje.</p>'}</div>`, 'narrow');
  },
  async paieskos() {
    const d = await api('GET', '/searches');
    return () => page(`<h1>Išsaugotos paieškos</h1>${d.items.length ? `<p>Pranešime, kai atsiras naujų skelbimų.</p><div class="list">${d.items.map(x => `<div class="li plain">${go('paieska?' + x.query, `<b>${esc(x.label)}</b>`)}${act('del-search', 'Ištrinti', 'b alt', `data-id="${x.id}"`)}</div>`).join('')}</div>` : empty('Pasirinkite filtrus paieškoje ir paspauskite „Pranešti apie naujus“.', go('paieska', 'Atidaryti paiešką', 'b'), 'telefonai')}`, 'narrow');
  },
  async apeliacija() { return () => page(`<h1>Apeliacija dėl apribotos paskyros</h1><p>Paaiškinkite, kodėl nesutinkate su sprendimu. Atsakymą gausite el. paštu.</p><form class="stack" data-form="appeal">${field('El. paštas', 'email', '', 'type="email" autocomplete="email" required')}${field('Slaptažodis', 'password', '', 'type="password" autocomplete="current-password" required')}${area('Paaiškinimas', 'text', 10, 2000)}<p class="err" role="alert"></p><button class="b">Pateikti apeliaciją</button></form>`, 'narrow'); },
  async 'pakeisti-pasta'() { return () => page(`<h1>Patvirtinkite naują el. paštą</h1><form class="stack" data-form="newmail"><p class="err" role="alert"></p><button class="b">Patvirtinti</button></form>`, 'narrow'); },
  async prisijungti() { return () => page(`<h1>Prisijunkite</h1><form class="stack" data-form="login">${field('El. paštas', 'email', '', 'type="email" autocomplete="email" required')}${field('Slaptažodis', 'password', '', 'type="password" autocomplete="current-password" required')}<label id="codebox" hidden>Kodas <small>Iš programėlės arba atsarginis kodas</small><input name="code" id="f-code" autocomplete="one-time-code" maxlength="12"></label><p class="err" role="alert"></p><button class="b">Prisijungti</button></form><p>${go('pamirsau', 'Pamiršau slaptažodį')}</p><p>Neturite paskyros? ${go('registracija', 'Užsiregistruokite')}</p>`, 'narrow'); },
  async pamirsau() { return () => page(`<h1>Atkurkite slaptažodį</h1><p>Įveskite paskyros el. paštą. Atsiųsime nuorodą naujam slaptažodžiui.</p><form class="stack" data-form="forgot">${field('El. paštas', 'email', '', 'type="email" autocomplete="email" required')}<p class="err" role="alert"></p><button class="b">Siųsti nuorodą</button></form>`, 'narrow'); },
  async atkurti() { return () => page(`<h1>Naujas slaptažodis</h1><form class="stack" data-form="reset">${field('Naujas slaptažodis <small>Bent 10 simbolių</small>', 'password', '', 'type="password" autocomplete="new-password" minlength="10" required')}<p class="err" role="alert"></p><button class="b">Išsaugoti slaptažodį</button></form>`, 'narrow'); },
  async patvirtinti() { return () => page(`<h1>Patvirtinkite el. paštą</h1><p>Liko vienas paspaudimas.</p><form class="stack" data-form="verify"><p class="err" role="alert"></p><button class="b">Patvirtinti el. paštą</button></form>`, 'narrow'); },
  async registracija() { return () => page(`<h1>Sukurkite paskyrą</h1><form class="stack" data-form="register">${field('El. paštas', 'email', '', 'type="email" autocomplete="email" required maxlength="200"')}${field('Slaptažodis <small>Bent 10 simbolių</small>', 'password', '', 'type="password" autocomplete="new-password" minlength="10" required')}${profileFields({ sellerType: 'private' })}<label class="ck"><input type="checkbox" name="agree" required><span>Sutinku su ${go('taisykles', 'taisyklėmis')}</span></label><p class="err" role="alert"></p><button class="b">Sukurti paskyrą</button></form>`, 'narrow'); },
  async bandymas() {
    return () => page(`<h1>Padėkite patobulinti SKELBORĄ</h1><p>Atlikite kelias užduotis ir parašykite, kur užstrigote. Trunka apie 10 minučių. Bandoma svetainė, o ne jūs, todėl klysti galima.</p>
      ${DEMO ? '<p>Naudotoją keičiate viršuje, oranžinėje juostoje.</p>' : ''}<ol class="tasks">${TASKS.map(t => `<li><b>${t[0]}</b><p>${t[1]}</p></li>`).join('')}</ol>
      <h2>Jūsų pastaba</h2><form class="stack" data-form="feedback"><label>Užduotis<select name="task" id="f-task"><option value="">Bendra pastaba</option>${TASKS.map(t => `<option>${t[0]}</option>`).join('')}</select></label><label>Kas buvo neaišku ar nepatogu?<textarea name="body" id="f-body" required minlength="3" maxlength="3000" placeholder="Pvz., ieškojau mygtuko, bet jo neradau"></textarea></label><p class="err" role="alert"></p><div><button class="b">${DEMO ? 'Kopijuoti pastabą' : 'Siųsti pastabą'}</button></div>${DEMO ? '<p class="small mute">Demonstracija pastabų nesiunčia. Nukopijavę įklijuokite ją žinutėje tam, kas atsiuntė šią nuorodą.</p>' : ''}</form>`, 'narrow');
  },
  async taisykles() {
    return () => page(`<h1>Taisyklės ir privatumas</h1><p class="tag hot" style="white-space:normal">Darbinis projektas. Prieš viešą paleidimą tekstą turi parengti arba patikrinti teisininkas.</p>
      <h2>Ko negalima skelbti</h2><p>Gyvūnų be privalomų duomenų, ginklų ir šaudmenų, narkotinių medžiagų, receptinių vaistų, tabako ir alkoholio, vogtų ar suklastotų prekių, asmens dokumentų, svetimų asmens duomenų ir kitų prekių, kuriomis prekiauti draudžia įstatymai.</p>
      <h2>Kaip vyksta pirkimas</h2><p>Siunčiama prekė nuperkama paspaudus „Pirkti dabar“ ir apmokama per 60 minučių. Atsiimant vietoje pirkėjas siunčia užklausą, pardavėjas ją priima, o atsiskaitote susitikę. Kol prijungtas tik bandomasis režimas, tikri pinigai nejuda.</p>
      ${feat?.fee ? `<h2>Kiek kainuoja</h2><p>Pardavėjai nemoka nieko ir gauna visą prekės kainą. Pirkėjas prie siunčiamos prekės kainos moka siuntimą ir pirkėjo apsaugą: ${String(feat.fee.percent).replace('.', ',')} % prekių kainos ir ${eur(feat.fee.cents).replace('Atiduodu', '0 €')}. Bendra suma rodoma prieš perkant.</p>
      <h2>Pirkėjo apsauga</h2><p>Pinigai laikomi, kol gaunate prekę. Pardavėjas turi išsiųsti per 5 darbo dienas, kitaip pinigai grąžinami. Gavę siuntą, per 2 dienas paspauskite „Viskas gerai“ arba „Turiu problemą“. Nieko nepranešus pinigai pervedami pardavėjui. Perkant iš verslininko šis laikas yra 14 dienų. Jei prekė neatitinka aprašymo, pardavėjas prašo ją grąžinti arba grąžina pinigus be prekės. Grąžinimo siuntą apmoka pirkėjas, o jam grąžinama visa sumokėta suma. Nesutarus sprendžia administracija.</p>` : ''}
      <h2>Kaip nagrinėjami pranešimai</h2><p>Kiekvieną pranešimą peržiūri administratorius. Sprendimas turi turėti motyvą, jį gauna skelbimo autorius ir pranešėjas. Dėl pašalinto skelbimo ar apribotos paskyros galima pateikti apeliaciją.</p>
      <h2>Kokie duomenys saugomi</h2><p>El. paštas (kitiems nerodomas), vardas, miestas, telefonas (jei nurodote), skelbimai, žinutės ir užsakymai. Pristatymo adresą pardavėjas mato tik priėmęs užsakymą. Naudojamas vienas būtinas prisijungimo slapukas, sekimo slapukų nėra. Laiškus apie užsakymus ir žinutes galite išjungti. Savo duomenis galite atsisiųsti, o paskyrą uždaryti paskyros puslapyje.</p>`, 'narrow');
  },
  async admin() {
    const [d, u] = await Promise.all([api('GET', '/admin/overview'), api('GET', '/admin/users')]);
    return () => { page(`<h1>Administravimas</h1><div class="nums">${[['users', 'naudotojai'], ['listings', 'aktyvūs skelbimai'], ['completed', 'užbaigti užsakymai'], ['reports', 'nauji pranešimai'], ['disputes', 'atviri ginčai'], ['appeals', 'apeliacijos']].map(([k, t]) => `<div><b>${d.counts[k]}</b>${t}</div>`).join('')}</div>
      <h2>Pranešimai</h2><div class="list">${d.reports.map(r => `<div class="li plain"><div><b>${esc(r.reason)}</b>: ${go(r.listingId ? 'skelbimas/' + r.listingId : 'pardavejas/' + r.userId, esc(r.target))}<p class="pre">${esc(r.detail)}</p><span class="mute small">Pranešė ${esc(r.reporter)}, ${when(r.createdAt)}</span></div><div class="row">${act('adm-report', r.listingId ? 'Pašalinti skelbimą' : 'Patvirtinti', 'b', `data-id="${r.id}" data-up="1"`)}${act('adm-report', 'Atmesti', 'b alt', `data-id="${r.id}"`)}</div></div>`).join('') || '<p class="mute">Naujų pranešimų nėra.</p>'}</div>
      <h2>Ginčai</h2><div class="list">${d.disputes.map(o => `<div class="li plain"><div><b>${esc(o.title)}</b>, ${eur(o.priceCents)}<p class="pre">${esc(o.reason)}</p><span class="mute small">Pirkėjas ${esc(o.buyer)}, pardavėjas ${esc(o.seller)}. ${esc(o.carrier)} ${esc(o.tracking)}</span></div><div class="row">${act('adm-order', 'Pirkėjo naudai', 'b', `data-id="${o.id}" data-win="buyer"`)}${act('adm-order', 'Pardavėjo naudai', 'b alt', `data-id="${o.id}" data-win="seller"`)}</div></div>`).join('') || '<p class="mute">Atvirų ginčų nėra.</p>'}</div>
      ${d.money ? `<h2>Mokėjimai</h2>${d.money.test ? `<p>${TEST} Pinigai nejuda.</p>` : ''}<div class="list">${d.money.rows.map(m => `<div class="li plain"><span>${PAYMENT_STATUS[m.status]}: ${m.n}</span><b>${eur(m.sum)}</b></div>`).join('') || '<p class="mute">Mokėjimų dar nėra.</p>'}</div>${d.money.rows.some(m => m.status === 'released' && m.fees) ? `<p>Pirkėjų apsaugos mokesčiai už užbaigtus užsakymus: <b>${eur(d.money.rows.find(m => m.status === 'released').fees)}</b></p>` : ''}${d.money.stuck.map(m => `<p class="err">Stringa mokėjimas ${m.id}: ${eur(m.amountCents)}, bandymų ${m.attempts}. ${esc(m.error)}</p>`).join('')}` : ''}
      ${d.stale.length ? `<h2>Užstrigę užsakymai</h2><p class="small mute">Išsiųsta, bet gavimas nepatvirtintas 14 dienų arba viena pusė apribota. Prieš spręsdami patikrinkite siuntos sekimą.</p><div class="list">${d.stale.map(o => `<div class="li plain"><div><b>${esc(o.title)}</b>, ${eur(o.priceCents)}<br><span class="mute small">Pirkėjas ${esc(o.buyer)}, pardavėjas ${esc(o.seller)}. ${esc(o.carrier)} ${esc(o.tracking)}${o.suspended ? '. Paskyra apribota' : ''}</span></div><div class="row">${act('adm-order', 'Pirkėjo naudai', 'b alt', `data-id="${o.id}" data-win="buyer"`)}${act('adm-order', 'Pardavėjo naudai', 'b alt', `data-id="${o.id}" data-win="seller"`)}</div></div>`).join('')}</div>` : ''}
      ${d.feedback.length ? `<h2>Bandytojų pastabos</h2><div class="list">${d.feedback.map(f => `<div class="li plain"><div>${f.task ? `<b>${esc(f.task)}</b>` : ''}<p class="pre">${esc(f.body)}</p><span class="mute small">${esc(f.author ?? 'Neprisijungęs')}, ${when(f.createdAt)}, ekranas ${esc(f.device)}</span></div>${act('fb-done', 'Atlikta', 'b alt', `data-id="${f.id}"`)}</div>`).join('')}</div>` : ''}
      <h2>Apeliacijos</h2><p class="small mute">Jei įmanoma, apeliaciją turėtų nagrinėti ne tas pats žmogus, kuris priėmė sprendimą.</p><div class="list">${d.appeals.map(a => `<div class="li plain"><div><b>${esc(a.author)}</b>: ${a.listingId ? go('skelbimas/' + a.listingId, esc(a.title)) : 'apribota paskyra'}<p class="pre">${esc(a.body)}</p>${a.removalReason ? `<span class="small mute">Pašalinimo motyvas: ${esc(a.removalReason)}</span>` : ''}</div><div class="row">${act('adm-appeal', 'Patenkinti', 'b', `data-id="${a.id}" data-up="1"`)}${act('adm-appeal', 'Atmesti', 'b alt', `data-id="${a.id}"`)}</div></div>`).join('') || '<p class="mute">Apeliacijų nėra.</p>'}</div>
      <h2>Naudotojai</h2><form class="row" data-form="adm-users"><div style="flex:1;min-width:180px"><input name="q" type="search" aria-label="Vardas arba el. paštas" placeholder="Vardas arba el. paštas"></div><button class="b alt">Ieškoti</button></form><div class="list" id="users">${userRows(u.items)}</div>
      <h2>Veiksmų žurnalas</h2><div class="list">${d.log.map(a => `<div class="li plain"><div><b>${esc(a.action)}</b>: ${esc(a.target)}<p>${esc(a.reason)}</p></div><span class="mute small">${esc(a.admin)}, ${when(a.createdAt)}</span></div>`).join('') || '<p class="mute">Įrašų dar nėra.</p>'}</div>`); };
  },
};
const TASKS = [['Raskite prekę', 'Raskite baldą Klaipėdoje, pigesnį nei 200 €.'], ['Paklauskite pardavėjo', 'Parašykite jam žinutę su klausimu apie prekę.'], ['Pasiūlykite kainą', 'Pasiūlykite mažesnę kainą už bet kurią prekę.'], ['Nusipirkite', 'Įdėkite dvi prekes į krepšelį ir išsiųskite užklausas.'], ['Įdėkite skelbimą', 'Parduokite ką nors iš savo namų, pridėkite nuotrauką.'], ['Pakeiskite nuomonę', 'Suraskite, kaip atšaukti užklausą arba grąžinti prekę.']];
const PRIVATE = ['ikelti', 'redaguoti', 'mano', 'megstami', 'zinutes', 'pokalbis', 'uzsakymai', 'uzsakymas', 'pranesimai', 'paskyra', 'admin', 'sauga', 'paieskos', 'statistika', 'bandomasis-mokejimas', 'krepselis', 'pasiulymai', 'mano-parduotuve', 'importas', 'balansas'];
const userRows = us => us.map(u => `<div class="li plain"><div><b>${esc(u.name)}</b> <span class="mute">${esc(u.email)}</span><div class="small mute">${SELLER_TYPES[u.sellerType]}, nuo ${day(u.createdAt)}</div></div>${u.role === 'admin' ? '<span class="tag">Administratorius</span>' : act('adm-user', u.status === 'active' ? 'Apriboti' : 'Atkurti', u.status === 'active' ? 'b red' : 'b alt', `data-id="${u.id}" data-to="${u.status === 'active' ? 'suspended' : 'active'}"`)}</div>`).join('') || '<p class="mute">Nieko nerasta.</p>';
const ownBtns = l => (l.multi ? `<div>${act('stock', 'Pakeisti kiekį', 'b alt')}</div>` : '') + (l.status === 'reserved' ? '<p class="small">Skelbimas rezervuotas pagal priimtą užsakymą.</p>' : `<div class="row">${l.status === 'active' ? act('st', 'Pratęsti 60 dienų', 'b alt', 'data-to="active"') + act('st', 'Paslėpti', 'b alt', 'data-to="hidden"') + act('st', 'Parduota kitur', 'b alt', 'data-to="sold"') : act('st', 'Aktyvinti', 'b alt', 'data-to="active"')}${act('st', 'Pašalinti', 'b red', 'data-to="removed"')}</div>`);
const profileFields = u => `${field('Vardas <small>Matomas visiems</small>', 'name', u.name, 'required minlength="2" maxlength="60" autocomplete="nickname"')}<div class="two">${field('Miestas', 'city', u.city, 'maxlength="60"')}${field('Telefonas <small>Nebūtina</small>', 'phone', u.phone, 'type="tel" maxlength="20"')}</div>
  <label>Kaip parduodate?<select name="sellerType" id="f-sellerType" data-toggle="company">${opts(SELLER_TYPES, u.sellerType)}</select></label><div class="two" id="company"${u.sellerType === 'company' ? '' : ' hidden'}>${field('Įmonės pavadinimas', 'companyName', u.companyName, 'maxlength="120"')}${field('Įmonės kodas', 'companyCode', u.companyCode, 'maxlength="12" inputmode="numeric"')}</div><div id="biz"${!u.sellerType || u.sellerType === 'private' ? ' hidden' : ''}>${field('Veiklos adresas <small>Matys pirkėjai: verslininkas privalo jį nurodyti</small>', 'businessAddress', u.businessAddress, 'maxlength="200"')}</div>`;
const attrFields = (list, v = {}) => list.map(a => { const need = typeof a.req === 'function' ? a.req(v) : a.req, lab = need || !a.req ? `${a.label}${a.req ? '' : ' <small>Nebūtina</small>'}` : `${a.label} <small>Nebūtina</small>`, r = need ? ' required' : ''; return a.options ? `<label>${lab}<select name="attr_${a.k}" id="f-attr_${a.k}"${r}><option value="">Pasirinkite</option>${a.options.map(o => `<option${o === v[a.k] ? ' selected' : ''}>${o}</option>`).join('')}</select></label>` : field(lab, 'attr_' + a.k, v[a.k], (a.type === 'num' ? 'inputmode="numeric" maxlength="8"' : 'maxlength="60"') + r); }).join('');
/** Formos dalis, kuri priklauso nuo kategorijos. */
const dynFields = l => {
  const c = l.category, contact = isContact(c, l.sub), price = c === 'darbas' ? 'Siūlomas atlyginimas nuo, € (bruto)' : contact ? 'Kaina, € <small>0, jei sutartinė</small>' : `Kaina, €${l.stock > 1 ? ' už vienetą' : ''} <small>0, jei atiduodate</small>`;
  return `<div class="two">${SUBS[c] ? `<label>Pogrupis<select name="sub" id="f-sub"${c === 'gyvunams' ? ' required' : ''}>${opts(SUBS[c], l.sub, 'Pasirinkite')}</select></label>` : ''}${contact ? '' : `<label>Būklė<select name="condition" id="f-condition">${opts(CONDITIONS, l.condition === 'na' ? 'good' : l.condition)}</select></label>`}
    ${field(price, 'price', l.price ?? '', 'required inputmode="decimal"')}${contact ? '' : field('Kiekis, vnt.', 'stock', l.stock ?? 1, 'inputmode="numeric" required maxlength="6"')}${attrFields(attrsFor(c, l.sub), l.attrs)}</div>
    ${c === 'gyvunams' && contact ? '<p class="small mute">Parduodant gyvūną skelbime reikia nurodyti registracijos numerį, amžių ir kilmės šalį, o šuniui, katei ar šeškui – ir mikroschemą.</p>' : c === 'nt' ? '<p class="small mute">Parduodant ar nuomojant pastatą skelbime nurodoma energinio naudingumo klasė iš sertifikato.</p>' : c === 'darbas' ? '<p class="small mute">Darbo skelbime darbdavys privalo nurodyti siūlomą atlyginimą arba jo intervalą. Reikalavimų dėl lyties, amžiaus ar šeimos rašyti negalima.</p>' : ''}
    ${contact ? '' : `<fieldset><legend>Pristatymas</legend>${Object.entries(DELIVERY).map(([k, v]) => `<label class="ck"><input type="checkbox" name="delivery" value="${k}"${l.delivery?.includes(k) ? ' checked' : ''}>${v}</label>`).join('')}</fieldset><label class="ck"><input type="checkbox" name="allowOffers"${l.allowOffers !== false ? ' checked' : ''}><span>Pirkėjai gali siūlyti savo kainą</span></label>`}
    ${CONFIRM[c] ? `<label class="ck"><input type="checkbox" name="confirm" required><span>${CONFIRM[c]}</span></label>` : ''}`;
};
const formState = el => { const f = Object.fromEntries(new FormData(el)); return { ...f, attrs: Object.fromEntries(Object.entries(f).filter(([k]) => k.startsWith('attr_')).map(([k, v]) => [k.slice(5), v])), delivery: el.querySelector('[name=delivery]') ? new FormData(el).getAll('delivery') : view.delivery ?? ['pickup'], stock: Number(f.stock) || 1, allowOffers: el.allowOffers ? el.allowOffers.checked : true }; };
const listingForm = l => `<h1>${l.id ? 'Redaguokite skelbimą' : 'Naujas skelbimas'}</h1><form class="stack" data-form="listing"><fieldset><legend>Nuotraukos, iki ${MAX_IMAGES}</legend><div class="thumbs" id="pics"></div></fieldset>
  <div class="two"><label>Kategorija<select name="category" id="f-category" required>${opts(CATEGORIES, l.category, 'Pasirinkite')}</select></label>${field('Miestas', 'city', l.city, 'required maxlength="60"')}</div>
  ${field('Pavadinimas', 'title', l.title, 'required minlength="5" maxlength="90" placeholder="Pvz., medinė virtuvės kėdė"')}<label>Aprašymas<textarea name="description" id="f-description" required minlength="10" maxlength="4000" placeholder="Būklė, matmenys, trūkumai">${esc(l.description)}</textarea></label>
  <div class="stack" id="dyn">${dynFields({ ...l, price: l.priceCents != null ? String(l.priceCents / 100).replace('.', ',') : '' })}</div><p class="err" role="alert"></p><button class="b">${l.id ? 'Išsaugoti' : 'Paskelbti'}</button></form>`;

const logo = s => `<span class="logoimg">${s.logo ? `<img src="${esc(s.logo)}" alt="">` : art(s.field)}</span>`;
function cartSum() {
  const el = document.querySelector('[data-form=checkout]'), paid = new Set(), prot = new Map(); let sum = 0, L = false, A = false; const box = document.getElementById('c-locker'), ad = document.getElementById('c-addr');
  for (const x of el.querySelectorAll('.citem:not([disabled])')) { const it = view.cart.find(i => i.id === x.dataset.id), d = x.querySelector('[name=d]').value, q = Math.max(1, Number(x.querySelector('[name=q]')?.value) || 1); sum += (it.agreedCents ?? it.priceCents) * q; if (!paid.has(it.sellerId + d)) { paid.add(it.sellerId + d); sum += view.f.courier?.prices[d] ?? 0; } if (d !== 'pickup') prot.set(it.sellerId + d, (prot.get(it.sellerId + d) ?? 0) + (it.agreedCents ?? it.priceCents) * q); if (d === 'locker' && box) L = true; else if (d !== 'pickup') A = true; }
  if (box) { box.hidden = !L; box.querySelector('select').required = L; } ad.hidden = !A; ad.querySelector('input').required = A; const pf = [...prot.values()].reduce((a, c) => a + protectionFor(c, view.f.fee), 0); document.getElementById('c-sum').innerHTML = `Iš viso ${eur(sum + pf).replace('Atiduodu', '0 €')}${pf ? `<br><span class="small mute" style="font-weight:400">Įskaičiuota pirkėjo apsauga ${eur(pf)}</span>` : ''}`;
}
function drawPics() {
  const box = document.getElementById('pics'), n = view.images.length + view.files.length;
  const cell = (url, first, main, rm) => `<div><img src="${esc(url)}" alt="">${first ? '<span class="tag hot">Pagrindinė</span>' : main}${rm}</div>`;
  box.innerHTML = view.images.map((i, k) => cell(i.url, k === 0, act('main-old', 'Pagrindinė', 'up', `data-id="${i.id}"`), act('rm-old', 'Pašalinti', '', `data-id="${i.id}"`))).join('')
    + view.files.map((f, k) => cell(f.url, k === 0 && !view.images.length, view.images.length ? '' : act('main-new', 'Pagrindinė', 'up', `data-k="${k}"`), act('rm-new', 'Pašalinti', '', `data-k="${k}"`))).join('')
    + (n < MAX_IMAGES ? `<label class="addpic">${icon('plus')}Pridėti<input type="file" id="file" accept="image/*" multiple></label>` : '');
}
/** Sumažina nuotrauką telefone. Kartu dingsta ir joje įrašyta vietos (GPS) informacija. */
async function shrink(file) {
  let bmp; try { bmp = await createImageBitmap(file); } catch { throw new Error(`Nepavyko atidaryti „${file.name}“. Tinka JPEG, PNG ir WebP.`); }
  const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height)), c = Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(bmp.width * k)), height: Math.max(1, Math.round(bmp.height * k)) });
  const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(bmp, 0, 0, c.width, c.height); bmp.close();
  return new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error('Nepavyko apdoroti nuotraukos.')), 'image/jpeg', .85));
}
function drawChat(ms) {
  const warn = m => { const w = m.mine || m.image ? '' : riskOf(m.body, location.host); return w && `<p class="warn">${icon('bell')}<span><b>Būkite atsargūs.</b> ${w}</span></p>`; };
  const key = ms.at(-1)?.id; if (key === view.last) return; view.last = key;
  document.getElementById('chat').innerHTML = ms.map(m => `<div class="msg ${m.mine ? 'me' : ''}">${m.image ? `<img src="${m.url ? esc(m.url) : `/api/messages/${m.id}/image`}" alt="Nuotrauka pokalbyje">` : esc(m.body)}<time>${when(m.createdAt)}</time></div>${warn(m)}`).join('');
  const end = () => scrollTo(0, document.body.scrollHeight); end(); document.querySelectorAll('#chat img').forEach(i => { i.onload = end; });
}
const refreshMe = async () => { const r = await api('GET', '/me'); me = r.user; unread = r.unread ?? { notifications: 0, messages: 0 }; };

async function render(keep) {
  const my = ++turn; clearInterval(timer);
  const [p, qs = ''] = path.split('?'), [name, id] = p.split('/'), fn = Object.hasOwn(P, name) ? P[name] : null;
  try {
    await Promise.all([refreshMe(), features()]); if (my !== turn) return;
    if (!me && PRIVATE.includes(name)) { afterLogin = path; return nav('prisijungti', true); }
    if (!fn) throw new Error('Tokio puslapio nėra.');
    const draw = await fn(id, new URLSearchParams(qs)); if (my !== turn) return;
    const y = scrollY; view = {}; draw();
    if (keep === true) scrollTo(0, y); else if (name !== 'pokalbis') scrollTo(0, typeof keep === 'number' ? keep : 0);
    const h = root.querySelector('h1'); document.title = name && h ? `${h.textContent} – SKELBORA` : 'SKELBORA – skelbimai Lietuvoje';
  } catch (e) { if (my === turn) page(empty(esc(e.message), act('retry', 'Bandyti dar kartą') + go('', 'Į pradžią'))); }
}

const reasonAsk = (title, ok, run) => ask(title, area('Sprendimo motyvas <small>Matys susiję naudotojai</small>', 'reason', 5, 500), ok, async f => { await run(f.reason); toast('Sprendimas įrašytas.'); render(true); });
const A = {
  retry: () => render(),
  async fav(b) { if (needLogin()) return; const on = b.getAttribute('aria-pressed') !== 'true'; await api(on ? 'PUT' : 'DELETE', '/favorites/' + b.dataset.id); b.setAttribute('aria-pressed', on); const n = b.dataset.n = Math.max(0, Number(b.dataset.n) + (on ? 1 : -1)); b.querySelector('.n').textContent = n || ''; b.ariaLabel = b.ariaLabel.replace(/, įsiminė \d+$/, '') + (n ? `, įsiminė ${n}` : ''); },
  async more(b) { const sp = new URLSearchParams(view.sp); sp.set('page', ++view.page); const d = await api('GET', '/listings?' + sp); document.getElementById('results').insertAdjacentHTML('beforeend', d.items.map(card).join('')); if (view.page >= d.pages) b.remove(); },
  prev: () => root.querySelector('.gal').scrollBy({ left: -root.querySelector('.gal').clientWidth, behavior: 'smooth' }),
  next: () => root.querySelector('.gal').scrollBy({ left: root.querySelector('.gal').clientWidth, behavior: 'smooth' }),
  async buy() {
    if (needLogin()) return; const { l } = view, f = await features(), lockers = f.courier && l.delivery.includes('locker') ? (await api('GET', '/lockers')).items : [], agreed = l.offer?.status === 'accepted', unit = agreed ? l.offer.amountCents : l.priceCents;
    const name = d => DELIVERY[d] + (f.courier && d !== 'pickup' ? `, ${eur(f.courier.prices[d])}` : ''), cities = [...new Set(lockers.map(x => x.city))];
    ask(f.payments && l.delivery.some(d => d !== 'pickup') ? 'Pirkti dabar' : 'Pirkimo užklausa', `<p>${esc(l.title)}, <b>${eur(unit)}</b>${agreed ? ' (sutarta kaina)' : ''}</p>${l.multi && !agreed ? `<label>Kiekis <small>Liko ${l.stock} vnt.</small><input name="quantity" id="b-qty" type="number" min="1" max="${Math.min(999, l.stock)}" value="1" required></label>` : ''}<label>Pristatymas<select name="delivery" id="b-delivery">${opts(Object.fromEntries(l.delivery.map(d => [d, name(d)])))}</select></label>
      ${lockers.length ? `<label id="b-locker">Paštomatas<select name="lockerId"><option value="">Pasirinkite</option>${cities.map(c => `<optgroup label="${esc(c)}">${lockers.filter(x => x.city === c).map(x => `<option value="${esc(x.id)}">${esc(x.name)}</option>`).join('')}</optgroup>`).join('')}</select></label>` : ''}
      <label id="b-addr"><span id="b-addrt"></span><small>Pardavėjas matys tik po ${f.payments ? 'apmokėjimo' : 'užsakymo priėmimo'}</small><input name="address" maxlength="200"></label>${area('Pastaba pardavėjui', 'note', 0, 500)}<div id="b-sum" role="status"></div>${f.payments?.test ? `<p>${TEST} Pinigai nebus nuskaityti.</p>` : ''}`, 'Siųsti užklausą',
      async v => { const r = await api('POST', '/orders', { ...v, quantity: Number(v.quantity ?? 1), listingId: l.id, priceCents: unit }); if (r.pay) return payFor(r.id); toast('Užklausa išsiųsta pardavėjui.'); nav('uzsakymas/' + r.id); });
    const $ = i => document.getElementById(i), upd = () => {
      const d = $('b-delivery').value, box = $('b-locker'), useBox = d === 'locker' && box, addr = d !== 'pickup' && !useBox, ship = f.courier?.prices[d] ?? 0, qty = Math.max(1, Number($('b-qty')?.value) || 1);
      if (box) { box.hidden = !useBox; box.querySelector('select').required = !!useBox; } $('b-addr').hidden = !addr; $('b-addr').querySelector('input').required = addr; $('b-addrt').textContent = d === 'locker' ? 'Kuris paštomatas?' : 'Pristatymo adresas';
      const direct = f.payments && d !== 'pickup' && unit * qty + ship > 0, prot = direct ? protectionFor(unit * qty, f.fee) : 0;
      $('b-sum').innerHTML = direct ? `<dl><dt>Prekė</dt><dd>${eur(unit * qty)}</dd>${prot ? `<dt>Pirkėjo apsauga</dt><dd>${eur(prot)}</dd>` : ''}<dt>Siuntimas</dt><dd>${ship ? eur(ship) : 'Nemokamai'}</dd><dt>Iš viso</dt><dd><b>${eur(unit * qty + ship + prot)}</b></dd></dl><p class="small mute">Prekė bus rezervuota jums, apmokėti turėsite per 60 minučių.</p>` : '<p>Užklausa neįpareigoja mokėti. Dėl apmokėjimo susitarsite su pardavėju.</p>';
      $('b-sum').closest('form').querySelector('.row .b').textContent = direct ? 'Pirkti ir apmokėti' : 'Siųsti užklausą';
    };
    $('b-delivery').onchange = upd; if ($('b-qty')) $('b-qty').oninput = upd; upd();
  },
  away(b) {
    const on = !!b.dataset.on, run = async () => { const r = await api('POST', '/me/away', { on }); toast(on ? `Paslėpta skelbimų: ${r.changed}.${r.kept ? ` Liko matomi: ${r.kept}, juos užsakė ir laukia atsakymo.` : ''}` : `Vėl matomi skelbimai: ${r.changed}.`); render(true); };
    return on ? ask('Išvykstate?', '<p>Aktyvūs skelbimai bus paslėpti. Matomi liks tik tie, kurių pirkėjai laukia jūsų atsakymo. Jau priimtus užsakymus vis tiek reikia įvykdyti.</p>', 'Paslėpti skelbimus', run) : run();
  },
  'imp-sample'() {
    const q = v => (/[";\n]/.test(v) ? `"${v.replaceAll('"', '""')}"` : v), rows = [[...IMPORT_COLS, 'Medžiaga'], ['Ąžuolinė pjaustymo lentelė', 'Rankų darbo, alyvuota. Matmenys 40 × 25 cm.', '24,90', 'Baldai ir namai', 'Namai ir buitis', 'Nauja', me.city || 'Vilnius', '12', 'Paštomatas, Kurjeris', 'Ąžuolas'], ['Medinė taburetė', 'Tvirta, tinka virtuvei ir dirbtuvėms.', '45', 'Baldai ir namai', 'Baldai', 'Nauja', me.city || 'Vilnius', '3', 'Atsiėmimas vietoje', 'Beržas']];
    const csv = rows.map(r => r.map(q).join(';')).join('\r\n'); if (DEMO) { document.getElementById('imp-text').value = csv; return toast('Pavyzdys įrašytas. Paspauskite „Patikrinti“.'); }
    const url = URL.createObjectURL(new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' })); Object.assign(document.createElement('a'), { href: url, download: 'SKELBORA-prekes.csv' }).click(); setTimeout(() => URL.revokeObjectURL(url), 5000);
  },
  async 'imp-go'() {
    const publish = document.getElementById('imp-pub').checked, { added } = await api('POST', '/listings/import', { items: view.rows.map(r => r.item), publish });
    toast(`Įkelta skelbimų: ${added}.`); nav('mano');
  },
  'all-cats'(b) { b.closest('.cats').classList.add('all'); b.remove(); },
  async 'to-cart'() { if (needLogin()) return; await api('PUT', '/cart/' + view.l.id, { quantity: 1 }); toast('Įdėta į krepšelį.'); render(true); },
  offer() { if (needLogin()) return; const { l } = view; ask('Siūlyti kainą', `<p>${esc(l.title)}. Skelbimo kaina ${eur(l.priceCents)}.</p><label>Jūsų kaina, €<input name="amount" inputmode="decimal" required></label><p class="small mute">Pardavėjas atsakys per 72 valandas. Sutarta kaina galios 48 valandas.</p>`, 'Siūlyti', async v => { await api('POST', `/listings/${l.id}/offers`, { amountCents: euros(v.amount) }); toast('Pasiūlymas išsiųstas.'); render(true); }); },
  async of(b) { const { action, id } = b.dataset, run = async (x = {}) => { await api('POST', `/offers/${id}/actions`, { action, ...x }); toast('Išsaugota.'); render(true); }; return action === 'counter' ? ask('Kita kaina', '<label>Jūsų kaina, €<input name="amount" inputmode="decimal" required></label>', 'Siūlyti', v => run({ amountCents: euros(v.amount) })) : run(); },
  stock() { ask('Prekių kiekis', `<label>Kiek turite dabar?<input name="n" type="number" min="1" max="100000" value="${view.l.stock || 1}" required></label>`, 'Išsaugoti', async v => { await api('POST', `/listings/${view.l.id}/stock`, { stock: Number(v.n) }); toast('Kiekis pakeistas.'); render(true); }); },
  async 'rm-cart'(b) { await api('DELETE', '/cart/' + b.dataset.id); render(true); },
  async follow(b) { if (needLogin()) return; const on = !!b.dataset.on; await api(on ? 'PUT' : 'DELETE', '/follows/' + b.dataset.id); toast(on ? 'Pranešime apie naujas prekes.' : 'Nebesekate.'); render(true); },
  write() { if (needLogin()) return; ask('Žinutė pardavėjui', area('Žinutė', 'text', 1, 2000), 'Siųsti', async f => { const r = await api('POST', '/conversations', { listingId: view.l.id, text: f.text }); nav('pokalbis/' + r.id); }); },
  async phone(b) { if (needLogin()) return; b.outerHTML = `<p class="big" style="font-size:22px">${esc((await api('GET', `/listings/${view.l.id}/phone`)).phone)}</p>`; },
  report(b) { if (needLogin()) return; ask('Pranešti administracijai', `<label>Priežastis<select name="reason">${REPORT_REASONS.map(r => `<option>${r}</option>`).join('')}</select></label>${area('Paaiškinimas', 'detail')}`, 'Pranešti', async f => { await api('POST', '/reports', { ...f, listingId: b.dataset.listing, userId: b.dataset.user }); toast('Ačiū, pranešimą peržiūrėsime.'); }); },
  st(b) { const to = b.dataset.to, run = async () => { await api('POST', `/listings/${view.l.id}/status`, { status: to }); toast('Išsaugota.'); to === 'removed' ? nav('mano') : render(true); };
    return to === 'active' ? run() : ask({ hidden: 'Paslėpti skelbimą?', sold: 'Pažymėti parduotu?', removed: 'Pašalinti skelbimą?' }[to], `<p>Laukiančios pirkimo užklausos bus atšauktos.${to === 'removed' ? ' Pašalinto skelbimo atkurti negalėsite.' : ''}</p>`, 'Patvirtinti', run); },
  order(b) {
    const a = b.dataset.action, { o } = view, run = async (f = {}) => { await api('POST', `/orders/${o.id}/actions`, { action: a, ...f }); toast('Užsakymas atnaujintas.'); render(true); };
    if (a === 'ship' && o.shipment) return run();
    if (a === 'ship') return ask('Siuntos duomenys', `<label>Vežėjas<input name="carrier" required minlength="2" maxlength="40" placeholder="Pvz., paštomatų tinklo pavadinimas"></label><label>Sekimo kodas<input name="tracking" required minlength="3" maxlength="60" autocapitalize="characters"></label>`, 'Pažymėti išsiųstu', run);
    if (a === 'dispute') return ask(o.payRequired ? 'Kokia problema?' : 'Pretenzija', area('Kas negerai? <small>Bent 10 simbolių</small>', 'reason', 10), 'Pateikti', run);
    if (a === 'accept') return run();
    ask({ reject: 'Atmesti užklausą?', cancel: 'Atšaukti užsakymą?', confirm: 'Ar prekę tikrai gavote?' }[a], `<p>${{ reject: 'Pirkėjas gaus pranešimą.', cancel: `Kita pusė gaus pranešimą, o prekė vėl bus laisva.${o.payment?.status === 'paid' ? ' Pinigai bus grąžinti pirkėjui.' : ''}`, confirm: `Užsakymas bus užbaigtas, pretenzijos pateikti nebegalėsite.${o.payment ? ' Pinigai bus pervesti pardavėjui.' : ''}` }[a]}</p>`, 'Patvirtinti', () => run());
  },
  withdraw() {
    const { o } = view;
    ask('Sutarties atsisakymas', `${field('Vardas ir pavardė', 'name', '', 'required minlength="3" maxlength="120" autocomplete="name"')}<dl><dt>Užsakymas</dt><dd>${esc(o.title)}, ${eur(o.priceCents)}</dd><dt>Pardavėjas</dt><dd>${esc(o.otherName)}</dd><dt>Patvirtinimas</dt><dd>${esc(me.email)}</dd></dl><p class="small mute">Patvirtinus, jūsų pareiškimas su data ir laiku bus išsiųstas jums ir pardavėjui.</p>`, 'Patvirtinti sutarties atsisakymą', async f => { await api('POST', `/orders/${o.id}/withdraw`, { ...f, confirm: true }); toast('Atsisakymas pateiktas.'); render(true); });
  },
  'wd-settle'() { ask('Ar prekę gavote ir pinigus grąžinote?', '<p>Pirkėjas gaus pranešimą, kad grąžinimas užbaigtas.</p>', 'Patvirtinti', async () => { await api('POST', `/orders/${view.o.id}/withdraw/settle`, {}); toast('Išsaugota.'); render(true); }); },
  pay: () => payFor(view.o.id),
  issue(b) {
    const a = b.dataset.action, run = async (f = {}) => { await api('POST', `/orders/${view.o.id}/issue`, { action: a, ...f }); toast('Išsaugota.'); render(true); };
    if (a === 'return_sent') return ask('Grąžinimo siunta', `<label>Vežėjas<input name="carrier" required minlength="2" maxlength="40"></label><label>Sekimo kodas<input name="tracking" required minlength="3" maxlength="60" autocapitalize="characters"></label>`, 'Išsaugoti', run);
    ask({ ask_return: 'Prašyti grąžinti prekę?', refund: 'Grąžinti pinigus be prekės?', return_ok: 'Ar prekę gavote atgal?' }[a], `<p>${{ ask_return: 'Pirkėjas išsiųs prekę savo lėšomis. Pinigai jam grįš, kai patvirtinsite, kad ją gavote.', refund: 'Prekė liks pirkėjui, o jam bus grąžinta visa sumokėta suma. Atšaukti nebus galima.', return_ok: 'Pirkėjui bus grąžinta visa sumokėta suma. Atšaukti nebus galima.' }[a]}</p>`, 'Patvirtinti', () => run());
  },
  extend() { ask('Prašyti daugiau laiko', '<p>Prašyti galima tik kartą. Terminas pasikeis, jei pirkėjas sutiks.</p><label>Kiek dar darbo dienų?<select name="days"><option>3</option><option>5</option></select></label>', 'Prašyti', async f => { await api('POST', `/orders/${view.o.id}/extend`, { days: Number(f.days) }); toast('Paklausėme pirkėjo.'); render(true); }); },
  async 'extend-answer'(b) { await api('POST', `/orders/${view.o.id}/extend`, { ok: !!b.dataset.ok }); toast(b.dataset.ok ? 'Terminas pratęstas.' : 'Terminas nepasikeitė.'); render(true); },
  async shipment() { await api('POST', `/orders/${view.o.id}/shipment`, {}); toast('Siunta sukurta.'); render(true); },
  async 'sim-ship'() { await api('POST', '/sandbox/shipments/' + view.o.id, {}); render(true); },
  async 'sim-pay'(b) { const r = await api('POST', '/sandbox/payments/' + view.payId, { ok: !!b.dataset.ok }); toast(b.dataset.ok ? 'Bandomasis mokėjimas pavyko.' : 'Bandomasis mokėjimas nepavyko. Galite bandyti dar kartą.'); nav('uzsakymas/' + r.orderId, true); },
  reply(b) { ask('Atsakymas į atsiliepimą', area('Atsakymas', 'text', 1), 'Paskelbti', async f => { await api('POST', `/reviews/${b.dataset.id}/reply`, f); render(true); }); },
  'rm-new'(b) { URL.revokeObjectURL(view.files[b.dataset.k].url); view.files.splice(b.dataset.k, 1); drawPics(); },
  async 'rm-old'(b) { await api('DELETE', `/listings/${view.id}/images/${b.dataset.id}`); view.images = view.images.filter(i => i.id !== b.dataset.id); drawPics(); },
  async 'save-search'(b) { if (needLogin()) return; await api('POST', '/searches', { query: view.sp.toString() }); b.remove(); toast('Išsaugota. Pranešime, kai atsiras naujų skelbimų.'); },
  async 'del-search'(b) { await api('DELETE', '/searches/' + b.dataset.id); render(true); },
  async block(b) { if (needLogin()) return; const on = !!b.dataset.on, run = async () => { await api(on ? 'PUT' : 'DELETE', '/blocks/' + b.dataset.id); toast(on ? 'Naudotojas užblokuotas.' : 'Naudotojas atblokuotas.'); render(true); };
    return on ? ask('Blokuoti naudotoją?', '<p>Vienas kitam negalėsite rašyti ir siųsti naujų užklausų. Jau pradėtą užsakymą užbaigti bus galima.</p>', 'Blokuoti', run) : run(); },
  appeal() { ask('Apeliacija', area('Kodėl nesutinkate? <small>Bent 10 simbolių</small>', 'text', 10, 2000), 'Pateikti', async f => { await api('POST', `/listings/${view.l.id}/appeal`, f); toast('Apeliacija pateikta.'); render(true); }); },
  email() { ask('Pakeisti el. paštą', `${field('Naujas el. paštas', 'email', '', 'type="email" required maxlength="200"')}${field('Slaptažodis', 'password', '', 'type="password" autocomplete="current-password" required')}`, 'Siųsti patvirtinimą', async f => { await api('POST', '/me/email', f); toast('Patvirtinimo nuorodą išsiuntėme nauju adresu.'); }); },
  '2fa-on'() {
    ask('Įjungti dviejų žingsnių prisijungimą', field('Slaptažodis', 'password', '', 'type="password" autocomplete="current-password" required'), 'Tęsti', async f => {
      const s = await api('POST', '/me/2fa/setup', f);
      setTimeout(() => ask('Susiekite programėlę', `<p>Nuskaitykite kodą kitu įrenginiu arba ${`<a href="${esc(s.uri)}">atidarykite programėlę šiame telefone</a>`}.</p><img src="${esc(s.qr)}" alt="QR kodas" width="220" height="220"><p class="small">Arba įveskite raktą ranka:<br><b style="overflow-wrap:anywhere">${esc(s.secret.match(/.{4}/g).join(' '))}</b></p>${field('6 skaitmenų kodas iš programėlės', 'code', '', 'inputmode="numeric" autocomplete="one-time-code" required maxlength="7"')}`, 'Įjungti', async g => {
        const { codes } = await api('POST', '/me/2fa/enable', g);
        setTimeout(() => ask('Išsisaugokite atsarginius kodus', `<p>Jei prarasite telefoną, prisijungsite vienu iš šių kodų. Kiekvienas tinka kartą, vėliau jų neberodysime.</p><pre class="codes">${codes.join('\n')}</pre>`, 'Išsisaugojau', async () => render(true)));
      }));
    });
  },
  '2fa-off'() { ask('Išjungti dviejų žingsnių prisijungimą?', `${field('Slaptažodis', 'password', '', 'type="password" autocomplete="current-password" required')}${field('Kodas iš programėlės arba atsarginis kodas', 'code', '', 'required maxlength="12" autocomplete="one-time-code"')}`, 'Išjungti', async f => { await api('POST', '/me/2fa/disable', f); toast('Išjungta.'); render(true); }); },
  async 'main-old'(b) { await api('PUT', `/listings/${view.id}/images/${b.dataset.id}/main`); const i = view.images.findIndex(x => x.id === b.dataset.id); view.images.unshift(...view.images.splice(i, 1)); drawPics(); },
  'main-new'(b) { view.files.unshift(...view.files.splice(b.dataset.k, 1)); drawPics(); },
  async 'fb-done'(b) { await api('POST', `/admin/feedback/${b.dataset.id}/done`, {}); render(true); },
  async logout() { await api('POST', '/auth/logout', {}); nav(''); },
  async resend() { await api('POST', '/auth/verify/resend', {}); toast('Laišką išsiuntėme. Patikrinkite ir šlamšto aplanką.'); },
  close() { ask('Uždaryti paskyrą?', `<p>Skelbimai bus pašalinti, asmens duomenys ištrinti. Atkurti nebus galima.</p><label>Slaptažodis<input type="password" name="password" required autocomplete="current-password"></label>`, 'Uždaryti visam laikui', async f => { await api('DELETE', '/me', f); toast('Paskyra uždaryta.'); nav(''); }); },
  'adm-report': b => reasonAsk('Pranešimo sprendimas', 'Patvirtinti', r => api('POST', '/admin/reports/' + b.dataset.id, { upheld: !!b.dataset.up, reason: r })),
  'adm-appeal': b => reasonAsk('Apeliacijos sprendimas', 'Patvirtinti', r => api('POST', '/admin/appeals/' + b.dataset.id, { accepted: !!b.dataset.up, reason: r })),
  'adm-order': b => reasonAsk('Ginčo sprendimas', 'Patvirtinti', r => api('POST', `/admin/orders/${b.dataset.id}/resolve`, { winner: b.dataset.win, reason: r })),
  'adm-user': b => reasonAsk(b.dataset.to === 'active' ? 'Atkurti paskyrą' : 'Apriboti paskyrą', 'Patvirtinti', r => api('POST', `/admin/users/${b.dataset.id}/status`, { status: b.dataset.to, reason: r })),
  'adm-remove': b => reasonAsk('Pašalinti skelbimą', 'Pašalinti', r => api('POST', `/admin/listings/${b.dataset.id}/remove`, { reason: r })),
  'adm-review': b => reasonAsk('Paslėpti atsiliepimą', 'Paslėpti', r => api('POST', `/admin/reviews/${b.dataset.id}/hide`, { reason: r })),
};
const payFor = async id => { const { url } = await api('POST', `/orders/${id}/pay`, {}); return url.startsWith('/') ? nav(url.slice(1)) : location.assign(url); };
const euros = s => { const t = s.replace(/[\s€]/g, '').replace(',', '.'); if (!/^\d+(\.\d{1,2})?$/.test(t)) throw new Error('Kainą įveskite skaičiais, pvz., 25 arba 25,50.'); return Math.round(Number(t) * 100); };
const entered = async () => { const p = afterLogin; afterLogin = ''; nav(p, true); };
const F = {
  async feedback(f, el) {
    const device = `${innerWidth}×${innerHeight}`;
    if (DEMO) { const t = `SKELBOROS pastaba${f.task ? ` (${f.task})` : ''}: ${f.body} [ekranas ${device}]`; try { await navigator.clipboard.writeText(t); toast('Nukopijuota.'); el.reset(); } catch { throw new Error('Nepavyko nukopijuoti. Pažymėkite tekstą ir nukopijuokite patys.'); } return; }
    await api('POST', '/feedback', { ...f, device, page: path }); el.reset(); toast('Ačiū, pastabą gavome.');
  },
  import(f) {
    const out = document.getElementById('imp-out'); out.innerHTML = ''; view.rows = null;
    const rows = tableToListings(parseTable(f.text), { city: me.city, confirm: f.confirm === 'on' }), bad = rows.filter(r => r.error); view.rows = rows;
    out.innerHTML = bad.length ? `<h2>Reikia pataisyti: ${bad.length} iš ${rows.length}</h2><p>Kol yra klaidų, nieko neįkeliame. Pataisykite lentelę ir patikrinkite dar kartą.</p><div class="list">${bad.map(r => `<div class="li plain"><div><b>${r.row} eilutė${r.title ? `: ${esc(r.title)}` : ''}</b><p class="err">${esc(r.error)}</p></div></div>`).join('')}</div>`
      : `<h2>Viskas tinka: ${rows.length}</h2><div class="list">${rows.slice(0, 50).map(({ item: l }) => `<div class="li plain"><div><b>${esc(l.title)}</b><br><span class="mute small">${CATEGORIES[l.category]}, ${esc(l.city)}${l.stock > 1 ? `, ${l.stock} vnt.` : ''}</span></div><b>${priceOf(l)}</b></div>`).join('')}</div>${rows.length > 50 ? `<p class="mute">Ir dar ${rows.length - 50}.</p>` : ''}<label class="ck"><input type="checkbox" id="imp-pub"><span>Skelbti iš karto, be nuotraukų</span></label><p class="small mute">Nepažymėjus skelbimai bus paslėpti: pridėsite nuotraukas ir aktyvinsite patys.</p><div>${act('imp-go', 'Įkelti skelbimus')}</div>`;
    out.scrollIntoView({ block: 'start', behavior: 'smooth' });
  },
  shops(f) { const sp = new URLSearchParams(Object.entries(f).filter(([, v]) => v.trim())); nav('imones' + (sp.size ? '?' + sp : '')); },
  async shop(f) { await api('PUT', '/me/shop', f); toast('Išsaugota.'); render(true); },
  async checkout(f, el) {
    const items = [...el.querySelectorAll('.citem:not([disabled])')].map(x => { const it = view.cart.find(i => i.id === x.dataset.id); return { listingId: it.id, quantity: Number(x.querySelector('[name=q]')?.value ?? 1), delivery: x.querySelector('[name=d]').value, address: f.address, lockerId: f.lockerId, priceCents: it.agreedCents ?? it.priceCents }; });
    if (!items.length) throw new Error('Nėra prekių, kurias būtų galima užsakyti.');
    const { results } = await api('POST', '/cart/checkout', { items }), bad = results.filter(r => r.error);
    const pay = new Set(results.filter(r => r.pay).map(r => r.orderId)), all = new Set(results.map(r => r.orderId));
    if (!bad.length) { if (pay.size === 1 && all.size === 1) return payFor([...pay][0]); toast(pay.size ? `Nupirkta. Apmokėkite per 60 minučių, užsakymų: ${pay.size}.` : `Išsiųsta užklausų: ${all.size}.`); return nav('uzsakymai'); }
    const names = bad.map(r => `${view.cart.find(i => i.id === r.listingId)?.title ?? 'Prekė'}: ${r.error}`).join('\n'); await render(true); const e = document.querySelector('.err:last-of-type') ?? document.querySelector('form .err'); if (e) { e.textContent = `Užsakyta prekių: ${results.length - bad.length} iš ${results.length}.\n${names}`; e.scrollIntoView({ block: 'center' }); }
  },
  search(f) { const sp = new URLSearchParams(); for (const [k, v] of Object.entries(f)) if (v.trim() && !(k === 'sort' && v === 'new')) sp.set(k, /^(min|max)$|_(min|max)$/.test(k) ? v.replace(',', '.').trim() : v.trim()); nav('paieska' + (sp.size ? '?' + sp : '')); },
  async login(f, el) {
    try { await api('POST', '/auth/login', f); } catch (e) {
      if (e.needCode) { const b = document.getElementById('codebox'), first = b.hidden; b.hidden = false; el.code.required = true; el.code.value = ''; el.code.focus(); if (first) return; }
      if (e.suspended) el.querySelector('.err').insertAdjacentHTML('afterend', `<p>${go('apeliacija', 'Pateikti apeliaciją')}</p>`);
      throw e;
    }
    await entered();
  },
  async appeal(f, el) { await api('POST', '/appeals/account', f); el.outerHTML = '<p role="status"><b>Apeliacija pateikta.</b> Atsakymą gausite el. paštu.</p>'; },
  async newmail() { await api('POST', '/auth/email', { token: location.hash.slice(1) }); toast('El. paštas pakeistas.'); nav(me ? 'sauga' : 'prisijungti', true); },
  async register(f) { await api('POST', '/auth/register', { ...f, agree: f.agree === 'on' }); toast('Paskyra sukurta. Patvirtinimo nuorodą išsiuntėme el. paštu.'); await entered(); },
  async forgot(f, el) { await api('POST', '/auth/forgot', f); el.outerHTML = '<p role="status"><b>Jei toks el. paštas registruotas, laišką netrukus gausite.</b> Patikrinkite ir šlamšto aplanką. Nuoroda galioja 1 valandą.</p>'; },
  async reset(f) { await api('POST', '/auth/reset', { ...f, token: location.hash.slice(1) }); toast('Slaptažodis pakeistas. Prisijunkite.'); nav('prisijungti', true); },
  async verify() { await api('POST', '/auth/verify', { token: location.hash.slice(1) }); toast('El. paštas patvirtintas.'); nav('', true); },
  async profile(f) { await api('PATCH', '/me', { ...f, emailNotify: f.emailNotify === 'on' }); toast('Išsaugota.'); render(true); },
  async password(f, el) { await api('POST', '/me/password', f); el.reset(); toast('Slaptažodis pakeistas, kiti įrenginiai atjungti.'); },
  async listing(f, el) {
    const st = formState(el); if (f.stock != null && !/^\d+$/.test(f.stock.trim())) throw new Error('Kiekį įveskite sveikuoju skaičiumi.');
    const body = { ...f, ...st, priceCents: euros(f.price), confirm: f.confirm === 'on' }, isNew = !view.id;
    if (isNew) view.id = (await api('POST', '/listings', body)).id; else await api('PATCH', '/listings/' + view.id, body);
    while (view.files.length) { // įkėlus dalį nuotraukų ir nutrūkus ryšiui, galima tęsti nuo tos pačios vietos
      const x = view.files[0]; let im;
      try { im = await api('POST', `/listings/${view.id}/images`, x.blob, true); } catch (e) { throw new Error(`Skelbimas išsaugotas, bet nuotraukos įkelti nepavyko: ${e.message}`); }
      view.images.push(im); view.files.shift();
    }
    toast(isNew ? 'Skelbimas paskelbtas.' : 'Išsaugota.'); nav('skelbimas/' + view.id);
  },
  async message(f, el) { await api('POST', `/conversations/${view.id}/messages`, f); el.reset(); drawChat((await api('GET', '/conversations/' + view.id)).messages); el.text.focus(); },
  async review(f) { await api('POST', `/orders/${view.o.id}/review`, { rating: Number(f.rating), text: f.text }); toast('Ačiū už atsiliepimą.'); render(true); },
  async 'adm-users'(f) { document.getElementById('users').innerHTML = userRows((await api('GET', '/admin/users?q=' + encodeURIComponent(f.q))).items); },
};
document.addEventListener('click', async e => {
  const g = e.target.closest('[data-go]');
  if (g && !e.metaKey && !e.ctrlKey && !e.shiftKey) { e.preventDefault(); return nav(g.dataset.go); }
  const b = e.target.closest('[data-act]'); if (!b) return;
  b.disabled = true; try { await A[b.dataset.act](b); } catch (x) { toast(x.message); } finally { b.disabled = false; }
});
document.addEventListener('submit', async e => {
  const el = e.target, name = el.dataset.form; if (!name) return; e.preventDefault();
  const b = el.querySelector('button.b'), err = el.querySelector('.err'); b.disabled = true; if (err) err.textContent = '';
  try { await F[name](Object.fromEntries(new FormData(el)), el); } catch (x) { if (err) { err.textContent = x.message; err.scrollIntoView({ block: 'center' }); } else toast(x.message); } finally { b.disabled = false; }
});
document.addEventListener('change', async e => {
  const t = e.target;
  if (t.dataset.toggle === 'company') { document.getElementById('company').hidden = t.value !== 'company'; document.getElementById('biz').hidden = t.value === 'private'; }
  if (['f-category', 'f-sub', 'f-attr_species', 'f-attr_type'].includes(t.id) && t.form?.dataset.form === 'listing') { const st = formState(t.form); view.delivery = st.delivery; document.getElementById('dyn').innerHTML = dynFields({ ...st, ...(t.id === 'f-category' && { sub: '', attrs: {} }) }); document.getElementById(t.id)?.focus(); }
  if (['f-category', 'f-sub'].includes(t.id) && t.closest('.filters')) { if (t.id === 'f-category') t.form.querySelectorAll('[name=sub],[name^=a_]').forEach(x => { x.disabled = true; }); t.form.requestSubmit(); }
  if (t.id === 'file') { const v = view, fs = [...t.files].slice(0, MAX_IMAGES - v.images.length - v.files.length); for (const f of fs) try { const blob = await shrink(f); v.files.push({ blob, url: URL.createObjectURL(blob) }); } catch (x) { toast(x.message); } if (v === view) drawPics(); }
  if (t.id === 'imp-file' && t.files[0]) {
    const buf = await t.files[0].arrayBuffer(), area = document.getElementById('imp-text'); t.value = '';
    if (buf.byteLength > 1e6) return toast('Failas per didelis, daugiausia 1 MB.');
    if (new Uint8Array(buf, 0, Math.min(2, buf.byteLength)).join() === '80,75') return toast('Tai „Excel“ failas. Išsaugokite jį kaip CSV arba nukopijuokite ląsteles ir įklijuokite.');
    let s; try { s = new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { s = new TextDecoder('windows-1257').decode(buf); } // senesnis lietuviškas „Excel“ taip saugo raides
    if (area) { area.value = s; area.form.requestSubmit(); }
  }
  if (t.hasAttribute('data-cart')) cartSum();
  if (t.id === 'logo-file' && t.files[0]) { try { await api('POST', '/me/shop/logo', await shrink(t.files[0]), true); toast('Logotipas pakeistas.'); render(true); } catch (x) { toast(x.message); } }
  if (t.id === 'chat-file' && t.files[0]) { const id = view.id; try { await api('POST', `/conversations/${id}/image`, await shrink(t.files[0]), true); if (view.id === id) drawChat((await api('GET', '/conversations/' + id)).messages); } catch (x) { toast(x.message); } t.value = ''; }
  if (t.id === 'demo-user') { DEMO.become(t.value); render(); }
});
const tip = e => { const c = e.target.closest?.('.chart'), o = document.querySelector('.tip'); if (!o) return; const i = c && e.target.closest('[data-tip]'); o.hidden = !i; if (i) { o.textContent = i.dataset.tip; const w = c.clientWidth; o.style.left = Math.min(w - o.offsetWidth, Math.max(0, i.offsetLeft + i.offsetWidth / 2 - o.offsetWidth / 2)) + 'px'; } };
document.addEventListener('pointerover', tip); document.addEventListener('pointerdown', tip);
document.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.target.matches('.send textarea') && matchMedia('(pointer:fine)').matches) { e.preventDefault(); e.target.form.requestSubmit(); } });
if (!DEMO) { history.scrollRestoration = 'manual'; addEventListener('popstate', e => { path = here(); render(e.state?.y ?? 0); }); path = here(); }
render();
