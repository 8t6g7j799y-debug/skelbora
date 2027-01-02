// Krepšelio užsakymas ir atsiliepimas.
import { payFor } from '../actions/orders.js';
import { api } from '../api.js';
import { shrink } from '../components/photos.js';
import { bundles } from '../pages/cart.js';
import { nav, render } from '../router.js';
import { state } from '../state.js';
import { toast } from '../ui.js';

export default {
  async checkout(f, el) {
    const percentOf = bundles(state.view.cart, el);
    const items = [...el.querySelectorAll('.citem:not([disabled])')].map(x => {
      const it = state.view.cart.find(i => i.id === x.dataset.id);
      return {
        listingId: it.id,
        quantity: Number(x.querySelector('[name=q]')?.value ?? 1),
        delivery: x.querySelector('[name=d]').value,
        address: f.address,
        lockerId: f.lockerId,
        phone: f.phone,
        priceCents: it.agreedCents ?? it.priceCents,
        bundlePercent: percentOf(x),
      };
    });
    if (!items.length) throw new Error('Nėra prekių, kurias būtų galima užsakyti.');
    const { results } = await api('POST', '/cart/checkout', { items }),
      bad = results.filter(r => r.error);
    const pay = new Set(results.filter(r => r.pay).map(r => r.orderId)),
      all = new Set(results.map(r => r.orderId));
    if (!bad.length) {
      if (pay.size === 1 && all.size === 1) return payFor([...pay][0]);
      toast(pay.size ? `Nupirkta. Apmokėkite per 60 minučių, užsakymų: ${pay.size}.` : `Išsiųsta užklausų: ${all.size}.`);
      return nav('uzsakymai');
    }
    const names = bad.map(r => `${state.view.cart.find(i => i.id === r.listingId)?.title ?? 'Prekė'}: ${r.error}`).join('\n');
    await render(true);
    const e = document.querySelector('.err:last-of-type') ?? document.querySelector('form .err');
    if (e) {
      e.textContent = `Užsakyta prekių: ${results.length - bad.length} iš ${results.length}.\n${names}`;
      e.scrollIntoView({ block: 'center' });
    }
  },
  async review(f) {
    const pics = [...document.getElementById('rev-file').files].slice(0, 3),
      { id } = await api('POST', `/orders/${state.view.o.id}/review`, { rating: Number(f.rating), text: f.text });
    let bad = 0;
    for (const p of pics) await api('POST', `/reviews/${id}/images`, await shrink(p), true).catch(() => bad++);
    toast(bad ? 'Atsiliepimas paskelbtas, bet ne visas nuotraukas pavyko įkelti.' : 'Ačiū už atsiliepimą.');
    render(true);
  },
};
