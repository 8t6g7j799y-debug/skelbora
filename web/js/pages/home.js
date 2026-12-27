// Pradžia ir paieška.
import { api } from '../api.js';
import { art, icon } from '../art.js';
import { opts } from '../format.js';
import { CATEGORIES, CONDITIONS, DELIVERY, SUBS, attrsFor } from '../shared.js';
import { state } from '../state.js';
import { act, card, empty, field, go, page, shell } from '../ui.js';

export default {
  async ''() {
    const [d, mine] = await Promise.all([
      api('GET', '/listings'),
      state.me ? api('GET', '/for-me').catch(() => ({ items: [] })) : { items: [] },
    ]);
    return () =>
      shell(
        `<section class="hero"><div class="w"><h1>Pirkite ir parduokite Lietuvoje</h1><form class="find" data-form="search" role="search"><input name="q" type="search" aria-label="Ko ieškote?" placeholder="Ko ieškote?" maxlength="100"><button class="b">Ieškoti</button></form></div></section>
      <div class="w stack" style="gap:28px"><nav class="cats" aria-label="Kategorijos">${Object.entries(CATEGORIES)
        .map(([k, v], i) => go('paieska?category=' + k, art(k) + v, i > 10 ? 'far' : ''))
        .join('')}${act('all-cats', `${icon('plus')}Visos`, 'morecats')}</nav>
      ${mine.items.length ? `<div class="stack"><div><h2>Jums</h2><p class="mute small">Pagal įsimintus skelbimus ir sekamas parduotuves</p></div><div class="grid">${mine.items.map(card).join('')}</div></div>` : ''}<div class="row sp"><h2>Naujausi skelbimai</h2>${go('paieska', 'Visi skelbimai')}</div>${d.items.length ? `<div class="grid">${d.items.slice(0, 12).map(card).join('')}</div>` : empty('Skelbimų dar nėra. Įdėkite pirmąjį.', go('ikelti', 'Įdėti skelbimą', 'b'), 'namai')}</div>`,
        'home',
      );
  },
  async paieska(_, sp) {
    const d = await api('GET', '/listings?' + sp),
      g = k => sp.get(k) ?? '';
    return () => {
      state.view = { sp, page: 1, pages: d.pages };
      page(`<h1>${SUBS[g('category')]?.[g('sub')] ?? CATEGORIES[g('category')] ?? 'Skelbimai'}</h1><details class="fbox"${innerWidth > 760 ? ' open' : ''}><summary class="b alt">Filtrai</summary><form class="filters" data-form="search">${field('Paieška', 'q', g('q'), 'type="search" placeholder="Ko ieškote?" maxlength="100"')}
        <label>Kategorija<select name="category" id="f-category">${opts(CATEGORIES, g('category'), 'Visos')}</select></label>${SUBS[g('category')] ? `<label>Pogrupis<select name="sub" id="f-sub">${opts(SUBS[g('category')], g('sub'), 'Visi')}</select></label>` : ''}<label>Būklė<select name="condition" id="f-condition">${opts(CONDITIONS, g('condition'), 'Visos')}</select></label>${field('Miestas', 'city', g('city'), 'maxlength="60"')}
        <label>Pristatymas<select name="delivery" id="f-delivery">${opts(DELIVERY, g('delivery'), 'Visi')}</select></label>${field('Kaina nuo, €', 'min', g('min'), 'inputmode="decimal"')}${field('Kaina iki, €', 'max', g('max'), 'inputmode="decimal"')}<label>Rikiuoti<select name="sort" id="f-sort">${opts({ new: 'Naujausi', cheap: 'Pigiausi', dear: 'Brangiausi' }, g('sort'))}</select></label>${attrsFor(
          g('category'),
          g('sub'),
        )
          .filter(a => !['reg', 'chip', 'born', 'expiry', 'amount'].includes(a.k))
          .map(a =>
            a.type === 'num'
              ? field(a.label + ' nuo', `a_${a.k}_min`, g(`a_${a.k}_min`), 'inputmode="numeric"') +
                field(a.label + ' iki', `a_${a.k}_max`, g(`a_${a.k}_max`), 'inputmode="numeric"')
              : a.options
                ? `<label>${a.label}<select name="a_${a.k}" id="f-a_${a.k}"><option value="">Visi</option>${a.options.map(o => `<option${o === g('a_' + a.k) ? ' selected' : ''}>${o}</option>`).join('')}</select></label>`
                : field(a.label, 'a_' + a.k, g('a_' + a.k), 'maxlength="60"'),
          )
          .join('')}<button class="b">Rodyti</button></form></details>
        <div class="row sp"><p class="mute" role="status">Rasta: ${d.more ? 'daugiau kaip ' : ''}${d.total}</p>${[...sp.keys()].some(k => !['sort', 'page'].includes(k)) ? act('save-search', 'Pranešti apie naujus', 'b alt') : ''}</div><details class="small"><summary>Kaip rikiuojami skelbimai?</summary><p>Pagal nutylėjimą pirmi rodomi naujausi. Pasirinkę „Pigiausi“ ar „Brangiausi“, rikiuojate pagal kainą. Paieškos žodžiai ir filtrai tik atrenka skelbimus. Mokamo iškėlimo nėra, pardavėjo įvertinimas eiliškumui įtakos neturi. „Panašūs skelbimai“ parenkami iš tos pačios kategorijos pagal pavadinimą ir kainą.</p></details>${d.items.length ? `<div class="grid" id="results">${d.items.map(card).join('')}</div>` : empty('Pagal šiuos filtrus nieko neradome. Pabandykite trumpesnį žodį arba nuimkite dalį filtrų.', go('paieska', 'Išvalyti filtrus', 'b alt'))}
        ${d.pages > 1 ? `<div>${act('more', 'Rodyti daugiau', 'b alt')}</div>` : ''}`);
    };
  },
};
