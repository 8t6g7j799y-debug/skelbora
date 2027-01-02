// Naršymas, žinutė pardavėjui, pranešimas administracijai.
import { api } from '../api.js';
import { forgetRecent } from '../components/recent.js';
import { esc, phoneLink } from '../format.js';
import { QUICK, quickChips } from '../pages/messages.js';
import { nav, needLogin, render } from '../router.js';
import { REPORT_REASONS } from '../shared.js';
import { root, state } from '../state.js';
import { area, ask, toast } from '../ui.js';

export default {
  async archive(b) {
    const on = !!b.dataset.on;
    await api('POST', `/conversations/${b.dataset.id}/archive`, { on });
    toast(on ? 'Pokalbis archyve. Gavus naują žinutę, jis grįš į sąrašą.' : 'Pokalbis grąžintas į sąrašą.');
    on ? nav('zinutes', true) : render(true);
  },
  retry: () => render(),
  async fav(b) {
    if (needLogin()) return;
    const on = b.getAttribute('aria-pressed') !== 'true';
    await api(on ? 'PUT' : 'DELETE', '/favorites/' + b.dataset.id);
    b.setAttribute('aria-pressed', on);
    const n = (b.dataset.n = Math.max(0, Number(b.dataset.n) + (on ? 1 : -1)));
    b.querySelector('.n').textContent = n || '';
    b.ariaLabel = b.ariaLabel.replace(/, įsiminė \d+$/, '') + (n ? `, įsiminė ${n}` : '');
  },
  async more(b) {
    const m = state.view.more,
      d = await api('GET', `${m.url}&page=${m.page + 1}`);
    if (m !== state.view.more) return;
    m.page++;
    document.getElementById('results').insertAdjacentHTML('beforeend', d.items.map(m.draw).join(''));
    if (m.page >= d.pages) b.remove();
  },
  async share() {
    const { l } = state.view,
      url = location.origin + '/skelbimas/' + l.id;
    try {
      if (navigator.share) return await navigator.share({ title: l.title, url });
      await navigator.clipboard.writeText(url);
      toast('Nuoroda nukopijuota.');
    } catch (e) {
      if (e.name !== 'AbortError') toast('Nepavyko. Nukopijuokite adresą iš naršyklės.');
    }
  },
  forget() {
    forgetRecent();
    render(true);
  },
  zoom(b) {
    const { l } = state.view,
      d = document.createElement('dialog');
    d.className = 'viewer';
    d.setAttribute('aria-label', 'Nuotraukos');
    d.innerHTML = `<div class="gal">${l.images.map((i, k) => `<div><img src="${esc(i.url)}" alt="${esc(l.title)}, ${k + 1} nuotrauka"></div>`).join('')}</div><button type="button" class="b alt" data-close>Uždaryti</button>${l.images.length > 1 ? '<div class="row"><button type="button" class="b alt" data-step="-1">Ankstesnė</button><button type="button" class="b alt" data-step="1">Kita</button></div>' : ''}`;
    document.body.append(d);
    d.showModal();
    const g = d.querySelector('.gal');
    const move = n => g.scrollBy({ left: n * g.clientWidth, behavior: 'smooth' });
    g.scrollLeft = Number(b.dataset.k) * g.clientWidth;
    d.addEventListener('close', () => d.remove());
    d.addEventListener('click', e => {
      const step = e.target.dataset.step;
      if (step) move(Number(step));
      else if (e.target.tagName !== 'IMG') d.close();
    });
    d.addEventListener('keydown', e => {
      if (e.key === 'ArrowRight') move(1);
      if (e.key === 'ArrowLeft') move(-1);
    });
  },
  prev: () => root.querySelector('.gal').scrollBy({ left: -root.querySelector('.gal').clientWidth, behavior: 'smooth' }),
  next: () => root.querySelector('.gal').scrollBy({ left: root.querySelector('.gal').clientWidth, behavior: 'smooth' }),
  'all-cats'(b) {
    b.closest('.cats').classList.add('all');
    b.remove();
  },
  async follow(b) {
    if (needLogin()) return;
    const on = !!b.dataset.on;
    await api(on ? 'PUT' : 'DELETE', '/follows/' + b.dataset.id);
    toast(on ? 'Pranešime apie naujas prekes.' : 'Nebesekate.');
    render(true);
  },
  quick(b) {
    const t = b.closest('form, .say').querySelector('textarea');
    t.value = b.textContent;
    t.dispatchEvent(new Event('input', { bubbles: true }));
    t.focus();
  },
  'close-filters'() {
    const f = document.querySelector('.fbox');
    f.open = false;
    f.querySelector('summary').focus();
  },
  write() {
    if (needLogin()) return;
    ask(
      'Žinutė pardavėjui',
      `<div class="chips" role="group" aria-label="Dažni klausimai">${quickChips(QUICK.buyer)}</div>${area('Žinutė', 'text', 1, 2000)}`,
      'Siųsti',
      async f => {
        const r = await api('POST', '/conversations', { listingId: state.view.l.id, text: f.text });
        nav('pokalbis/' + r.id);
      },
    );
  },
  async phone(b) {
    if (needLogin()) return;
    b.outerHTML = `<p class="big" style="font-size:22px">${phoneLink((await api('GET', `/listings/${state.view.l.id}/phone`)).phone)}</p>`;
  },
  report(b) {
    if (needLogin()) return;
    ask(
      'Pranešti administracijai',
      `<label>Priežastis<select name="reason">${REPORT_REASONS.map(r => `<option>${r}</option>`).join('')}</select></label>${area('Paaiškinimas', 'detail')}`,
      'Pranešti',
      async f => {
        await api('POST', '/reports', { ...f, listingId: b.dataset.listing, userId: b.dataset.user });
        toast('Ačiū, pranešimą peržiūrėsime.');
      },
    );
  },
};
