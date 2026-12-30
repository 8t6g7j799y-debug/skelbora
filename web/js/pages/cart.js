// Krepšelis.
import { api, features } from '../api.js';
import { esc, eur, opts } from '../format.js';
import { DELIVERY, bundlePercent, bundlePrice, protectionFor } from '../shared.js';
import { state } from '../state.js';
import { TEST, act, bundleText, empty, go, page, phoneField, pic, shipPrice } from '../ui.js';

/** Vieno pardavėjo prekės tuo pačiu pristatymo būdu – viena siunta, kuriai taikoma nuolaida. */
export function bundles(cart, el) {
  const n = new Map(),
    keyOf = x => cart.find(i => i.id === x.dataset.id).sellerId + x.querySelector('[name=d]').value,
    boxes = [...el.querySelectorAll('.citem:not([disabled])')],
    qty = x => Math.max(1, Number(x.querySelector('[name=q]')?.value) || 1);
  for (const x of boxes) n.set(keyOf(x), (n.get(keyOf(x)) ?? 0) + qty(x));
  return x => bundlePercent(n.get(keyOf(x)), cart.find(i => i.id === x.dataset.id).bundle);
}

export function cartSum() {
  const el = document.querySelector('[data-form=checkout]'),
    sent = new Map(),
    prot = new Map();
  const percentOf = bundles(state.view.cart, el);
  let sum = 0,
    saved = 0,
    L = false,
    A = false;
  const box = document.getElementById('c-locker'),
    ad = document.getElementById('c-addr');
  for (const x of el.querySelectorAll('.citem:not([disabled])')) {
    const it = state.view.cart.find(i => i.id === x.dataset.id),
      d = x.querySelector('[name=d]').value,
      q = Math.max(1, Number(x.querySelector('[name=q]')?.value) || 1);
    const unit = it.agreedCents ?? bundlePrice(it.priceCents, percentOf(x));
    sum += unit * q;
    if (!it.agreedCents) saved += (it.priceCents - unit) * q;
    if (d !== 'pickup')
      sent.set(it.sellerId + d, { d, items: [...(sent.get(it.sellerId + d)?.items ?? []), { parcel: it.parcel, quantity: q }] });
    if (d !== 'pickup') prot.set(it.sellerId + d, (prot.get(it.sellerId + d) ?? 0) + unit * q);
    if (d === 'locker' && box) L = true;
    else if (d !== 'pickup') A = true;
  }
  let big = false;
  for (const x of sent.values()) {
    const c = shipPrice(state.view.f, x.d, x.items);
    if (c === null) big = true;
    sum += c ?? 0;
  }
  const ph = document.getElementById('c-phone');
  if (ph) {
    ph.hidden = !sent.size;
    ph.querySelector('input').required = !!sent.size;
  }
  if (box) {
    box.hidden = !L;
    box.querySelector('select').required = L;
  }
  ad.hidden = !A;
  ad.querySelector('input').required = A;
  const pf = [...prot.values()].reduce((a, c) => a + protectionFor(c, state.view.f.fee), 0);
  el.querySelector('div > button.b:not([type=button])').disabled = big;
  if (big) {
    document.getElementById('c-sum').innerHTML =
      '<span class="err small">Tiek prekių į vieną paštomato skyrių netelpa. Pasirinkite kurjerį arba pirkite dalimis.</span>';
    return;
  }
  document.getElementById('c-sum').innerHTML =
    `Iš viso ${eur(sum + pf).replace('Atiduodu', '0 €')}${saved ? `<br><span class="tag ok">Nuolaida kelioms prekėms −${eur(saved)}</span>` : ''}${pf ? `<br><span class="small mute" style="font-weight:400">Įskaičiuota pirkėjo apsauga ${eur(pf)}</span>` : ''}`;
}

export default {
  async krepselis() {
    const [f, d, { last }] = await Promise.all([
        features(),
        api('GET', '/cart'),
        api('GET', '/orders/last-delivery').catch(() => ({ last: null })),
      ]),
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
                    `<section class="buy stack"><h2>${go('pardavejas/' + g[0].sellerId, esc(g[0].sellerName))}</h2>${bundleText(g[0].bundle) ? `<p class="small">${bundleText(g[0].bundle)}</p>` : ''}${g
                      .map(
                        x => `<fieldset class="citem" data-id="${x.id}"${x.available ? '' : ' disabled'}>${pic(x)}<div class="stack" style="gap:8px"><div>${go('skelbimas/' + x.id, `<b>${esc(x.title)}</b>`)}<div>${eur(x.agreedCents ?? x.priceCents)}${x.agreedCents ? ' (sutarta kaina)' : ''}</div></div>
        ${x.available ? `<div class="two"><label>Pristatymas<select name="d" data-cart>${opts(Object.fromEntries(x.delivery.map(k => [k, DELIVERY[k] + (f.courier && k !== 'pickup' ? `, nuo ${eur(shipPrice(f, k, [{ parcel: x.parcel }]) ?? 0)}` : '')])))}</select></label>${x.multi && !x.agreedCents ? `<label>Kiekis<input name="q" type="number" min="1" max="${Math.min(999, x.stock)}" value="${x.quantity}" data-cart required></label>` : ''}</div>` : '<p class="err">Prekės nebėra arba neužtenka kiekio.</p>'}</div>${act('rm-cart', 'Pašalinti', 'b alt', `data-id="${x.id}"`)}</fieldset>`,
                      )
                      .join('')}</section>`,
                )
                .join('')}
        ${lockers.length ? `<label id="c-locker" hidden>Paštomatas<select name="lockerId"><option value="">Pasirinkite</option>${lockers.map(x => `<option value="${esc(x.id)}">${esc(x.name)}</option>`).join('')}</select></label>` : ''}<label id="c-addr" hidden><span>Pristatymo adresas${lockers.length ? '' : ' arba paštomatas'}</span><small>Pardavėjas matys tik po ${f.payments ? 'apmokėjimo' : 'užsakymo priėmimo'}</small><input name="address" maxlength="200" minlength="5"></label>
        ${f.courier ? phoneField(last?.phone || state.me.phone, ' id="c-phone" hidden') : ''}
        <p class="big" id="c-sum" role="status"></p>${f.payments?.test ? `<p>${TEST} Pinigai nejuda.</p>` : ''}<p class="err" role="alert"></p><div><button class="b">${f.payments ? 'Pirkti' : 'Siųsti užklausas'}</button></div></form>`
            : empty('Krepšelis tuščias.', go('paieska', 'Naršyti skelbimus', 'b'), 'kita')
        }`,
        'narrow',
      );
      if (d.items.length) cartSum();
    };
  },
};
