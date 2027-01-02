// Svetainės pradžia: naršyklės įvykiai nukreipiami į veiksmus (actions/) ir formas (forms/).
import { addBulk } from './components/bulk.js';
import { PLACES } from './cities.js';
import { countPicked } from './components/pick.js';
import { draftSoon } from './components/draft.js';
import { startDevice } from './components/device.js';
import { connect, startLive } from './live.js';
import { countFilters } from './components/filters.js';
import { hint } from './components/hint.js';
import A from './actions/index.js';
import { api, refreshMe } from './api.js';
import { drawPics, dynFields, formState } from './components/listing-form.js';
import { shrink } from './components/photos.js';
import { choose, closeSuggest, suggest, suggestKey } from './components/suggest.js';
import F from './forms/index.js';
import { cartSum } from './pages/cart.js';
import { reloadChat } from './pages/messages.js';
import { watchNet } from './net.js';
import { here, nav, render } from './router.js';
import { MAX_IMAGES } from './shared.js';
import { DEMO, state } from './state.js';
import { badges, toast } from './ui.js';

document.addEventListener('input', e => {
  if (e.target.hasAttribute('data-suggest')) suggest(e.target);
  const f = e.target.form;
  if (f?.id === 'f-search' && e.target.type !== 'checkbox' && e.target.tagName === 'INPUT') countFilters(f);
  if (f?.dataset.form === 'listing') {
    draftSoon(state.view);
    if (e.target.name === 'title') hint(f);
  }
});

/** Miesto laukui pasiūlomi pavadinimai: taip visi rašo vienodai ir veikia atstumas. */
document.addEventListener('focusin', e => {
  if (e.target.name !== 'city' || e.target.list) return;
  if (!document.getElementById('cities')) {
    const d = Object.assign(document.createElement('datalist'), { id: 'cities' });
    for (const p of PLACES.values()) d.append(new Option(p.name, p.name));
    document.body.append(d);
  }
  e.target.setAttribute('list', 'cities');
});
let brandsOf = '';
document.addEventListener('focusin', async e => {
  if (e.target.hasAttribute?.('data-suggest') && !e.target.value) suggest(e.target);
  const c = 'brands' in e.target.dataset && e.target.form?.category?.value;
  if (!c || c === brandsOf) return;
  brandsOf = c;
  const d = await api('GET', '/brands?category=' + c).catch(() => (brandsOf = ''));
  if (!d || brandsOf !== c) return;
  const list =
    document.getElementById('brands') ?? document.body.appendChild(Object.assign(document.createElement('datalist'), { id: 'brands' }));
  list.replaceChildren(...d.items.map(x => Object.assign(document.createElement('option'), { value: x })));
});
document.addEventListener('focusout', e => {
  if (e.target.hasAttribute?.('data-suggest')) closeSuggest(e.target);
});

// Paspaudus pasiūlymą laukas neturi prarasti žymeklio, kitaip sąrašas dingtų anksčiau nei suveiktų paspaudimas.
document.addEventListener('mousedown', e => {
  if (e.target.closest('.sug')) e.preventDefault();
});

document.addEventListener('click', async e => {
  const s = e.target.closest('.sug [data-to]');
  if (s) {
    e.preventDefault();
    return choose(s.dataset.to, s.closest('.sbox').querySelector('input'));
  }
  const g = e.target.closest('[data-go]');
  if (g && !e.metaKey && !e.ctrlKey && !e.shiftKey) {
    e.preventDefault();
    return nav(g.dataset.go);
  }
  const b = e.target.closest('[data-act]');
  if (!b) return;
  b.disabled = true;
  try {
    await A[b.dataset.act](b);
  } catch (x) {
    toast(x.message);
  } finally {
    b.disabled = false;
  }
});

// Paspaudus šalia, kelių pasirinkimų sąrašas užsidaro.
document.addEventListener('pointerdown', e => {
  for (const d of document.querySelectorAll('.multi[open], .allcats[open]')) if (!d.contains(e.target)) d.open = false;
});
document.addEventListener('submit', async e => {
  const el = e.target,
    name = el.dataset.form;
  if (!name) return;
  e.preventDefault();
  const b = el.querySelector('button:not([type=button])'),
    err = el.querySelector('.err');
  if (b) b.disabled = true;
  if (err) err.textContent = '';
  try {
    await F[name](Object.fromEntries(new FormData(el)), el);
  } catch (x) {
    if (err) {
      err.textContent = x.message;
      err.scrollIntoView({ block: 'center' });
    } else toast(x.message);
  } finally {
    if (b) b.disabled = false;
  }
});

document.addEventListener('change', async e => {
  const t = e.target;
  if ('many' in t.dataset) {
    const box = t.closest('.multi'),
      on = [...box.querySelectorAll('[data-many]:checked')].map(x => x.value);
    box.querySelector('[type=hidden]').value = on.join('|');
    box.querySelector('b').textContent = on.join(', ') || 'Visi';
  }
  if (t.id === 'f-parcel') t.form.dataset.parcel = 'own';
  if (t.dataset.toggle === 'company') {
    document.getElementById('company').hidden = t.value !== 'company';
    document.getElementById('biz').hidden = t.value === 'private';
  }
  if (['f-category', 'f-sub', 'f-attr_species', 'f-attr_type'].includes(t.id) && t.form?.dataset.form === 'listing') {
    const form = t.form; // perpiešus laukus t gali nebebūti formoje
    const st = formState(t.form);
    state.view.delivery = st.delivery;
    document.getElementById('dyn').innerHTML = dynFields({ ...st, ...(t.id === 'f-category' && { sub: '', attrs: {} }) });
    document.getElementById(t.id)?.focus();
    if (['f-category', 'f-sub'].includes(t.id)) {
      delete form.dataset.auto;
      hint(form, true);
    }
  }
  if (['f-category', 'f-sub'].includes(t.id) && t.closest('.filters')) {
    if (t.id === 'f-category')
      t.form.querySelectorAll('[name=sub],[name^=a_]').forEach(x => {
        x.disabled = true;
      });
    state.filters = innerWidth <= 760; // telefone filtrų langas lieka atidarytas
    t.form.requestSubmit();
    t.form.inert = true; // kol kraunasi nauji laukai, įrašytas tekstas dingtų
  } else if (t.form?.id === 'f-search' && !t.hasAttribute('data-auto')) countFilters(t.form);
  if (t.id === 'file') {
    const v = state.view,
      fs = [...t.files].slice(0, MAX_IMAGES - v.pics.length);
    for (const f of fs)
      try {
        const blob = await shrink(f);
        v.pics.push({ blob, url: URL.createObjectURL(blob) });
      } catch (x) {
        toast(x.message);
      }
    if (v === state.view) drawPics();
    draftSoon(v, 0);
  }
  if (t.id === 'bulk-file' && t.files.length) {
    const fs = [...t.files];
    t.value = '';
    await addBulk(fs);
  }
  if (t.id === 'imp-file' && t.files[0]) {
    const buf = await t.files[0].arrayBuffer(),
      area = document.getElementById('imp-text');
    t.value = '';
    if (buf.byteLength > 1e6) return toast('Failas per didelis, daugiausia 1 MB.');
    if (new Uint8Array(buf, 0, Math.min(2, buf.byteLength)).join() === '80,75')
      return toast('Tai „Excel“ failas. Išsaugokite jį kaip CSV arba nukopijuokite ląsteles ir įklijuokite.');
    let s;
    try {
      s = new TextDecoder('utf-8', { fatal: true }).decode(buf);
    } catch {
      s = new TextDecoder('windows-1257').decode(buf);
    } // senesnis lietuviškas „Excel“ taip saugo raides
    if (area) {
      area.value = s;
      area.form.requestSubmit();
    }
  }
  if (t.classList.contains('pick')) countPicked();
  if (t.hasAttribute('data-auto')) t.form.requestSubmit();
  if (t.hasAttribute('data-cart')) cartSum();
  if (t.id === 'logo-file' && t.files[0]) {
    try {
      await api('POST', '/me/shop/logo', await shrink(t.files[0]), true);
      toast('Logotipas pakeistas.');
      render(true);
    } catch (x) {
      toast(x.message);
    }
  }
  if (t.id === 'avatar-file' && t.files[0]) {
    try {
      await api('POST', '/me/avatar', await shrink(t.files[0]), true);
      await refreshMe();
      toast('Nuotrauka pakeista.');
      render(true);
    } catch (x) {
      toast(x.message);
    }
  }
  if (t.id === 'rev-file')
    document.getElementById('rev-pics').innerHTML = [...t.files]
      .slice(0, 3)
      .map(f => `<img src="${URL.createObjectURL(f)}" alt="">`)
      .join('');
  if (t.id === 'chat-file' && t.files[0]) {
    const id = state.view.id;
    try {
      await api('POST', `/conversations/${id}/image`, await shrink(t.files[0]), true);
      if (state.view.id === id) await reloadChat();
    } catch (x) {
      toast(x.message);
    }
    t.value = '';
  }
  if (t.id === 'demo-user') {
    DEMO.become(t.value);
    render();
  }
});

const tip = e => {
  const c = e.target.closest?.('.chart'),
    o = document.querySelector('.tip');
  if (!o) return;
  const i = c && e.target.closest('[data-tip]');
  o.hidden = !i;
  if (i) {
    o.textContent = i.dataset.tip;
    const w = c.clientWidth;
    o.style.left = Math.min(w - o.offsetWidth, Math.max(0, i.offsetLeft + i.offsetWidth / 2 - o.offsetWidth / 2)) + 'px';
  }
};

document.addEventListener('pointerover', tip);

document.addEventListener('pointerdown', tip);

document.addEventListener('keydown', e => {
  const fb = e.key === 'Escape' && innerWidth <= 760 && document.querySelector('.fbox[open]');
  if (fb) {
    fb.open = false;
    fb.querySelector('summary').focus();
  }
  if (e.target.hasAttribute?.('data-suggest') && suggestKey(e)) return e.preventDefault();
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.target.matches('.send textarea') && matchMedia('(pointer:fine)').matches) {
    e.preventDefault();
    e.target.form.requestSubmit();
  }
});

if (!DEMO) {
  history.scrollRestoration = 'manual';
  addEventListener('popstate', e => {
    state.path = here();
    render(e.state?.y ?? 0);
  });
  state.path = here();
  startDevice();
  startLive();
  watchNet();
  state.onPage = () => {
    connect();
    badges();
  };
}

render();
