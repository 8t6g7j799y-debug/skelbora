// Krepšelis.
import { api, features } from '../api.js';
import { esc, eur, opts } from '../format.js';
import { DELIVERY, protectionFor } from '../shared.js';
import { state } from '../state.js';
import { TEST, act, empty, go, page, pic } from '../ui.js';

export function cartSum() {
  const el = document.querySelector('[data-form=checkout]'),
    paid = new Set(),
    prot = new Map();
  let sum = 0,
    L = false,
    A = false;
  const box = document.getElementById('c-locker'),
    ad = document.getElementById('c-addr');
  for (const x of el.querySelectorAll('.citem:not([disabled])')) {
    const it = state.view.cart.find(i => i.id === x.dataset.id),
      d = x.querySelector('[name=d]').value,
      q = Math.max(1, Number(x.querySelector('[name=q]')?.value) || 1);
    sum += (it.agreedCents ?? it.priceCents) * q;
    if (!paid.has(it.sellerId + d)) {
      paid.add(it.sellerId + d);
      sum += state.view.f.courier?.prices[d] ?? 0;
    }
    if (d !== 'pickup') prot.set(it.sellerId + d, (prot.get(it.sellerId + d) ?? 0) + (it.agreedCents ?? it.priceCents) * q);
    if (d === 'locker' && box) L = true;
    else if (d !== 'pickup') A = true;
  }
  if (box) {
    box.hidden = !L;
    box.querySelector('select').required = L;
  }
  ad.hidden = !A;
  ad.querySelector('input').required = A;
  const pf = [...prot.values()].reduce((a, c) => a + protectionFor(c, state.view.f.fee), 0);
  document.getElementById('c-sum').innerHTML =
    `Iš viso ${eur(sum + pf).replace('Atiduodu', '0 €')}${pf ? `<br><span class="small mute" style="font-weight:400">Įskaičiuota pirkėjo apsauga ${eur(pf)}</span>` : ''}`;
}

export default {
  async krepselis() {
    const [f, d] = await Promise.all([features(), api('GET', '/cart')]),
      lockers = f.courier ? (await api('GET', '/lockers')).items : [],
      groups = Object.groupBy
        ? Object.groupBy(d.items, x => x.sellerId)
        : d.items.reduce((a, x) => ((a[x.sellerId] ??= []).push(x), a), {});
    return () => {
      state.view = { cart: d.items, f };
      page(
        `<h1>Krepšelis</h1>${
          d.items.length
            ? `<p>Vieno pardavėjo prekės tuo pačiu pristatymo būdu keliauja viena siunta. ${f.payments ? 'Siunčiamas prekes perkate iškart, kiekvienam pardavėjui apmokate atskirai per 60 minučių. Atsiimant vietoje pardavėjui siunčiama užklausa.' : 'Kiekvienam pardavėjui siunčiama atskira užklausa.'}</p><form class="stack" data-form="checkout">${Object.values(
                groups,
              )
                .map(
                  g =>
                    `<section class="buy stack"><h2>${go('pardavejas/' + g[0].sellerId, esc(g[0].sellerName))}</h2>${g
                      .map(
                        x => `<fieldset class="citem" data-id="${x.id}"${x.available ? '' : ' disabled'}>${pic(x)}<div class="stack" style="gap:8px"><div>${go('skelbimas/' + x.id, `<b>${esc(x.title)}</b>`)}<div>${eur(x.agreedCents ?? x.priceCents)}${x.agreedCents ? ' (sutarta kaina)' : ''}</div></div>
        ${x.available ? `<div class="two"><label>Pristatymas<select name="d" data-cart>${opts(Object.fromEntries(x.delivery.map(k => [k, DELIVERY[k] + (f.courier && k !== 'pickup' ? `, ${eur(f.courier.prices[k])}` : '')])))}</select></label>${x.multi && !x.agreedCents ? `<label>Kiekis<input name="q" type="number" min="1" max="${Math.min(999, x.stock)}" value="${x.quantity}" data-cart required></label>` : ''}</div>` : '<p class="err">Prekės nebėra arba neužtenka kiekio.</p>'}</div>${act('rm-cart', 'Pašalinti', 'b alt', `data-id="${x.id}"`)}</fieldset>`,
                      )
                      .join('')}</section>`,
                )
                .join('')}
        ${lockers.length ? `<label id="c-locker" hidden>Paštomatas<select name="lockerId"><option value="">Pasirinkite</option>${lockers.map(x => `<option value="${esc(x.id)}">${esc(x.name)}</option>`).join('')}</select></label>` : ''}<label id="c-addr" hidden><span>Pristatymo adresas${lockers.length ? '' : ' arba paštomatas'}</span><small>Pardavėjas matys tik po ${f.payments ? 'apmokėjimo' : 'užsakymo priėmimo'}</small><input name="address" maxlength="200" minlength="5"></label>
        <p class="big" id="c-sum" role="status"></p>${f.payments?.test ? `<p>${TEST} Pinigai nejuda.</p>` : ''}<p class="err" role="alert"></p><div><button class="b">${f.payments ? 'Pirkti' : 'Siųsti užklausas'}</button></div></form>`
            : empty('Krepšelis tuščias.', go('paieska', 'Naršyti skelbimus', 'b'), 'kita')
        }`,
        'narrow',
      );
      if (d.items.length) cartSum();
    };
  },
};
