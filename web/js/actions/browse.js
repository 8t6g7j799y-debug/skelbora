// Naršymas, žinutė pardavėjui, pranešimas administracijai.
import { api } from '../api.js';
import { esc } from '../format.js';
import { nav, needLogin, render } from '../router.js';
import { REPORT_REASONS } from '../shared.js';
import { root, state } from '../state.js';
import { area, ask, card, toast } from '../ui.js';

export default {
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
    const sp = new URLSearchParams(state.view.sp);
    sp.set('page', ++state.view.page);
    const d = await api('GET', '/listings?' + sp);
    document.getElementById('results').insertAdjacentHTML('beforeend', d.items.map(card).join(''));
    if (state.view.page >= d.pages) b.remove();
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
  write() {
    if (needLogin()) return;
    ask('Žinutė pardavėjui', area('Žinutė', 'text', 1, 2000), 'Siųsti', async f => {
      const r = await api('POST', '/conversations', { listingId: state.view.l.id, text: f.text });
      nav('pokalbis/' + r.id);
    });
  },
  async phone(b) {
    if (needLogin()) return;
    b.outerHTML = `<p class="big" style="font-size:22px">${esc((await api('GET', `/listings/${state.view.l.id}/phone`)).phone)}</p>`;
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
