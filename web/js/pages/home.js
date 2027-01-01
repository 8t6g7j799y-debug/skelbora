// Pradžia ir paieška.
import { api } from '../api.js';
import { art, icon } from '../art.js';
import { recentIds } from '../components/recent.js';
import { esc, opts } from '../format.js';
import { CATEGORIES, CONDITIONS, DELIVERY, SUBS, attrsFor } from '../shared.js';
import { DEMO, state } from '../state.js';
import { brandList, act, card, empty, field, go, moreBtn, page, searchBox, shell } from '../ui.js';

/** Įjungti filtrai: paspaudus filtras nuimamas. */
function chips(sp) {
  const g = k => sp.get(k),
    attrs = attrsFor(g('category'), g('sub'));
  const name = k => {
    const v = g(k);
    if (k === 'q') return `„${v}“`;
    if (k === 'category') return CATEGORIES[v];
    if (k === 'sub') return SUBS[g('category')]?.[v];
    if (k === 'condition') return CONDITIONS[v];
    if (k === 'delivery') return DELIVERY[v];
    if (k === 'city') return v;
    if (k === 'min' || k === 'max') return `${k === 'min' ? 'nuo' : 'iki'} ${v} €`;
    const m = k.match(/^a_(\w+?)(?:_(min|max))?$/),
      a = m && attrs.find(x => x.k === m[1]);
    return a && `${a.label}: ${m[2] ? (m[2] === 'min' ? 'nuo ' : 'iki ') : ''}${v.replaceAll('|', ', ')}`;
  };
  const list = [...sp.keys()].map(k => [k, name(k)]).filter(([, t]) => t);
  if (!list.length) return '';
  return `<div class="chips" role="group" aria-label="Įjungti filtrai">${list
    .map(([k, t]) => {
      const rest = new URLSearchParams(
        [...sp].filter(
          ([x]) =>
            x !== k && x !== 'page' && !(k === 'category' && (x === 'sub' || x.startsWith('a_'))) && !(k === 'sub' && x.startsWith('a_')),
        ),
      );
      return go(
        'paieska' + (rest.size ? '?' + rest : ''),
        `${esc(t)}<span aria-hidden="true">×</span><span class="sr">, nuimti filtrą</span>`,
        'chip',
      );
    })
    .join('')}</div>`;
}

/** Filtras su keliais pasirinkimais. Reikšmės keliauja viename lauke, atskirtos „|“. */
const many = (a, v) => {
  const on = v.split('|').filter(Boolean);
  return `<details class="multi"><summary><span>${a.label}</span><b>${on.length ? esc(on.join(', ')) : 'Visi'}</b></summary><div role="group" aria-label="${a.label}">${a.options.map(o => `<label class="ck"><input type="checkbox" data-many value="${o}"${on.includes(o) ? ' checked' : ''}>${o}</label>`).join('')}</div><input type="hidden" name="a_${a.k}" value="${esc(v)}"></details>`;
};
/** Greitieji filtrai: pogrupiai, o kai jų nėra – pagrindinė savybė (pvz., butas, namas). */
function quick(sp) {
  const c = sp.get('category'),
    main = attrsFor(c).find(a => a.chips),
    [key, list] = SUBS[c] ? ['sub', Object.entries(SUBS[c])] : main ? ['a_' + main.k, main.options.map(o => [o, o])] : [];
  if (!key || sp.get(key)) return '';
  return list
    .map(([k, t]) => {
      const n = new URLSearchParams(sp);
      n.set(key, k);
      n.delete('page');
      return go('paieska?' + n, t, 'chip');
    })
    .join('');
}

/** Kol skelbimų mažai, pradžia kviečia dalyvauti, o ne rodo tuščią lentyną. */
const FEW = 24;
const opening = n =>
  `<section class="buy start stack"><h2>${n ? 'SKELBORA ką tik atsidarė' : 'SKELBORA atsidaro. Būkite pirmi'}</h2><p>Kol skelbimų dar nedaug, jūsiškis bus matomas pirmame puslapyje.</p><ul><li>Skelbti nemokama, o jūs gaunate visą savo kainą.</li><li>Skelbimui reikia nuotraukos, pavadinimo ir kainos.</li><li>Neradote, ko ieškote? Pranešime, kai atsiras.</li></ul><div class="row">${go('ikelti', 'Įdėti skelbimą', 'b')}${go('kaip-veikia', 'Kaip tai veikia', 'b alt')}</div></section>`;
/** Ko laukia pirkėjai. Paspaudus atsidaro naujas skelbimas su parinkta kategorija. */
const wanted = list =>
  list.length
    ? `<section class="stack"><div><h2>To žmonės laukia</h2><p class="mute small">Turite? Įdėkite skelbimą, ir laukiantiems netrukus pranešime.</p></div><div class="chips">${list
        .map(x =>
          go(
            `ikelti?category=${x.category}${x.sub ? '&sub=' + x.sub : ''}`,
            `${esc(x.name)} <span class="mute">laukia ${x.people}</span>`,
            'chip',
          ),
        )
        .join('')}</div></section>`
    : '';
/** Tuščia kategorija ir per siauri filtrai yra skirtingi dalykai. */
const nothing = sp => {
  const c = sp.get('category'),
    only = c && [...sp.keys()].every(k => ['category', 'sub', 'sort', 'page'].includes(k)),
    s = sp.get('sub');
  return only
    ? empty(
        `Čia skelbimų dar nėra.<br>Pranešime, kai atsiras pirmas, arba įdėkite savo.`,
        `<div class="row mid">${act('save-search', 'Pranešti, kai atsiras')}${go(`ikelti?category=${c}${s ? '&sub=' + s : ''}`, 'Įdėti skelbimą', 'b alt')}</div>`,
        c,
      )
    : empty(
        'Pagal šiuos filtrus nieko neradome. Pabandykite trumpesnį žodį, nuimkite dalį filtrų arba paprašykite pranešti, kai atsiras.',
        `<div class="row mid">${sp.size ? act('save-search', 'Pranešti, kai atsiras') : ''}${go('paieska', 'Išvalyti filtrus', 'b alt')}</div>`,
      );
};

export default {
  async ''() {
    const seen = recentIds();
    const [d, want, mine, past] = await Promise.all([
      api('GET', '/listings'),
      api('GET', '/demand').catch(() => ({ items: [] })),
      state.me ? api('GET', '/for-me').catch(() => ({ items: [] })) : { items: [] },
      seen.length ? api('GET', '/listings?ids=' + seen.join(',')).catch(() => ({ items: [] })) : { items: [] },
    ]);
    past.items.sort((a, b) => seen.indexOf(a.id) - seen.indexOf(b.id));
    return () =>
      shell(
        `<section class="hero"><div class="w"><h1>Pirkite ir parduokite Lietuvoje</h1><form class="find" data-form="search" role="search">${searchBox('', 'aria-label="Ko ieškote?"')}<button class="b">Ieškoti</button></form></div></section>
      <div class="w stack" style="gap:28px"><nav class="cats" aria-label="Kategorijos">${Object.entries(CATEGORIES)
        .map(([k, v], i) => go('paieska?category=' + k, art(k) + v, i > 10 ? 'far' : ''))
        .join('')}${act('all-cats', `${icon('plus')}Visos`, 'morecats')}</nav>
      ${!DEMO && d.total < FEW ? opening(d.total) : state.me ? '' : `<div class="buy hello"><p><b>${state.feat?.fee ? 'Pinigai pardavėją pasiekia tik jums gavus prekę' : 'Skelbti ir pirkti nemokama'}</b><br>Skelbimą įdėti nieko nekainuoja, o pardavėjas gauna visą savo kainą.</p>${go('kaip-veikia', 'Kaip tai veikia')}</div>`}${past.items.length ? `<div class="stack"><div class="row sp"><h2>Neseniai žiūrėjote</h2>${act('forget', 'Išvalyti', 'b alt')}</div><div class="strip">${past.items.map(card).join('')}</div></div>` : ''}${mine.items.length ? `<div class="stack"><div><h2>Jums</h2><p class="mute small">Pagal įsimintus skelbimus ir sekamas parduotuves</p></div><div class="grid">${mine.items.map(card).join('')}</div></div>` : ''}${d.items.length ? `<div class="row sp"><h2>Naujausi skelbimai</h2>${go('paieska', 'Visi skelbimai')}</div><div class="grid">${d.items.slice(0, 12).map(card).join('')}</div>` : ''}${wanted(want.items)}</div>`,
        'home',
      );
  },
  async paieska(_, sp) {
    const d = await api('GET', '/listings?' + sp),
      g = k => sp.get(k) ?? '';
    return () => {
      state.view = { sp };
      page(`<h1>${SUBS[g('category')]?.[g('sub')] ?? CATEGORIES[g('category')] ?? 'Skelbimai'}</h1><div class="bar"><details class="fbox"${innerWidth > 760 ? ' open' : ''}><summary class="b alt">Filtrai</summary><form class="filters" id="f-search" data-form="search"><label>Paieška${searchBox(g('q'), 'id="f-q"')}</label>
        <label>Kategorija<select name="category" id="f-category">${opts(CATEGORIES, g('category'), 'Visos')}</select></label>${SUBS[g('category')] ? `<label>Pogrupis<select name="sub" id="f-sub">${opts(SUBS[g('category')], g('sub'), 'Visi')}</select></label>` : ''}<label>Būklė<select name="condition" id="f-condition">${opts(CONDITIONS, g('condition'), 'Visos')}</select></label>${field('Miestas', 'city', g('city'), 'maxlength="60"')}
        <label>Pristatymas<select name="delivery" id="f-delivery">${opts(DELIVERY, g('delivery'), 'Visi')}</select></label>${field('Kaina nuo, €', 'min', g('min'), 'inputmode="decimal"')}${field('Kaina iki, €', 'max', g('max'), 'inputmode="decimal"')}${attrsFor(
          g('category'),
          g('sub'),
        )
          .filter(a => !a.quiet)
          .map(a =>
            a.type === 'num'
              ? field(a.label + ' nuo', `a_${a.k}_min`, g(`a_${a.k}_min`), 'inputmode="numeric"') +
                field(a.label + ' iki', `a_${a.k}_max`, g(`a_${a.k}_max`), 'inputmode="numeric"')
              : a.multi
                ? many(a, g('a_' + a.k))
                : a.options
                  ? `<label>${a.label}<select name="a_${a.k}" id="f-a_${a.k}"><option value="">Visi</option>${a.options.map(o => `<option${o === g('a_' + a.k) ? ' selected' : ''}>${o}</option>`).join('')}</select></label>`
                  : field(a.label, 'a_' + a.k, g('a_' + a.k), 'maxlength="60"' + brandList(a)),
          )
          .join(
            '',
          )}<button class="b">Rodyti</button></form></details><p class="mute" role="status">Rasta: ${d.more ? 'daugiau kaip ' : ''}${d.total}</p><label class="sortbox"><span class="sr">Rikiuoti</span><select name="sort" id="f-sort" form="f-search" data-auto>${opts({ new: 'Naujausi', cheap: 'Pigiausi', dear: 'Brangiausi' }, g('sort'))}</select></label></div>
        ${
          quick(sp) ? `<nav class="chips subs" aria-label="Pogrupiai">${quick(sp)}</nav>` : ''
        }${[...sp.keys()].some(k => !['sort', 'page'].includes(k)) ? `<div class="row sp">${chips(sp)}${d.items.length || d.near?.length ? act('save-search', 'Pranešti apie naujus', 'b alt') : ''}</div>` : ''}${d.items.length ? `<div class="grid" id="results">${d.items.map(card).join('')}</div>` : d.near?.length ? `<p><b>Tiksliai „${esc(g('q'))}“ neradome.</b> Galbūt ieškojote šių:</p><div class="grid">${d.near.map(card).join('')}</div>` : nothing(sp)}
        ${moreBtn(d, '/listings?' + new URLSearchParams([...sp].filter(([k]) => k !== 'page')), card)}<details class="small"><summary>Kaip rikiuojami skelbimai?</summary><p>Pagal nutylėjimą pirmi rodomi naujausi. Pasirinkę „Pigiausi“ ar „Brangiausi“, rikiuojate pagal kainą. Paieškos žodžiai ir filtrai tik atrenka skelbimus. Mokamo iškėlimo nėra, pardavėjo įvertinimas eiliškumui įtakos neturi. „Panašūs skelbimai“ parenkami iš tos pačios kategorijos pagal pavadinimą ir kainą.</p></details>`);
    };
  },
};
