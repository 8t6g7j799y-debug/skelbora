// Pirkimas, krepšelis, derybos ir užsakymo eiga.
import { api, features } from '../api.js';
import { esc, eur, euros, opts } from '../format.js';
import { nav, needLogin, render } from '../router.js';
import { DELIVERY, protectionFor } from '../shared.js';
import { state } from '../state.js';
import { TEST, area, ask, field, toast } from '../ui.js';

export const payFor = async id => {
  const { url } = await api('POST', `/orders/${id}/pay`, {});
  return url.startsWith('/') ? nav(url.slice(1)) : location.assign(url);
};

export default {
  async buy() {
    if (needLogin()) return;
    const { l } = state.view,
      f = await features(),
      lockers = f.courier && l.delivery.includes('locker') ? (await api('GET', '/lockers')).items : [],
      agreed = l.offer?.status === 'accepted',
      unit = agreed ? l.offer.amountCents : l.priceCents;
    const name = d => DELIVERY[d] + (f.courier && d !== 'pickup' ? `, ${eur(f.courier.prices[d])}` : ''),
      cities = [...new Set(lockers.map(x => x.city))];
    ask(
      f.payments && l.delivery.some(d => d !== 'pickup') ? 'Pirkti dabar' : 'Pirkimo užklausa',
      `<p>${esc(l.title)}, <b>${eur(unit)}</b>${agreed ? ' (sutarta kaina)' : ''}</p>${l.multi && !agreed ? `<label>Kiekis <small>Liko ${l.stock} vnt.</small><input name="quantity" id="b-qty" type="number" min="1" max="${Math.min(999, l.stock)}" value="1" required></label>` : ''}<label>Pristatymas<select name="delivery" id="b-delivery">${opts(Object.fromEntries(l.delivery.map(d => [d, name(d)])))}</select></label>
      ${
        lockers.length
          ? `<label id="b-locker">Paštomatas<select name="lockerId"><option value="">Pasirinkite</option>${cities
              .map(
                c =>
                  `<optgroup label="${esc(c)}">${lockers
                    .filter(x => x.city === c)
                    .map(x => `<option value="${esc(x.id)}">${esc(x.name)}</option>`)
                    .join('')}</optgroup>`,
              )
              .join('')}</select></label>`
          : ''
      }
      <label id="b-addr"><span id="b-addrt"></span><small>Pardavėjas matys tik po ${f.payments ? 'apmokėjimo' : 'užsakymo priėmimo'}</small><input name="address" maxlength="200"></label>${area('Pastaba pardavėjui', 'note', 0, 500)}<div id="b-sum" role="status"></div>${f.payments?.test ? `<p>${TEST} Pinigai nebus nuskaityti.</p>` : ''}`,
      'Siųsti užklausą',
      async v => {
        const r = await api('POST', '/orders', { ...v, quantity: Number(v.quantity ?? 1), listingId: l.id, priceCents: unit });
        if (r.pay) return payFor(r.id);
        toast('Užklausa išsiųsta pardavėjui.');
        nav('uzsakymas/' + r.id);
      },
    );
    const $ = i => document.getElementById(i),
      upd = () => {
        const d = $('b-delivery').value,
          box = $('b-locker'),
          useBox = d === 'locker' && box,
          addr = d !== 'pickup' && !useBox,
          ship = f.courier?.prices[d] ?? 0,
          qty = Math.max(1, Number($('b-qty')?.value) || 1);
        if (box) {
          box.hidden = !useBox;
          box.querySelector('select').required = !!useBox;
        }
        $('b-addr').hidden = !addr;
        $('b-addr').querySelector('input').required = addr;
        $('b-addrt').textContent = d === 'locker' ? 'Kuris paštomatas?' : 'Pristatymo adresas';
        const direct = f.payments && d !== 'pickup' && unit * qty + ship > 0,
          prot = direct ? protectionFor(unit * qty, f.fee) : 0;
        $('b-sum').innerHTML = direct
          ? `<dl><dt>Prekė</dt><dd>${eur(unit * qty)}</dd>${prot ? `<dt>Pirkėjo apsauga</dt><dd>${eur(prot)}</dd>` : ''}<dt>Siuntimas</dt><dd>${ship ? eur(ship) : 'Nemokamai'}</dd><dt>Iš viso</dt><dd><b>${eur(unit * qty + ship + prot)}</b></dd></dl><p class="small mute">Prekė bus rezervuota jums, apmokėti turėsite per 60 minučių.</p>`
          : '<p>Užklausa neįpareigoja mokėti. Dėl apmokėjimo susitarsite su pardavėju.</p>';
        $('b-sum').closest('form').querySelector('.row .b').textContent = direct ? 'Pirkti ir apmokėti' : 'Siųsti užklausą';
      };
    $('b-delivery').onchange = upd;
    if ($('b-qty')) $('b-qty').oninput = upd;
    upd();
  },
  async 'to-cart'() {
    if (needLogin()) return;
    await api('PUT', '/cart/' + state.view.l.id, { quantity: 1 });
    toast('Įdėta į krepšelį.');
    render(true);
  },
  offer() {
    if (needLogin()) return;
    const { l } = state.view;
    ask(
      'Siūlyti kainą',
      `<p>${esc(l.title)}. Skelbimo kaina ${eur(l.priceCents)}.</p><label>Jūsų kaina, €<input name="amount" inputmode="decimal" required></label><p class="small mute">Pardavėjas atsakys per 72 valandas. Sutarta kaina galios 48 valandas.</p>`,
      'Siūlyti',
      async v => {
        await api('POST', `/listings/${l.id}/offers`, { amountCents: euros(v.amount) });
        toast('Pasiūlymas išsiųstas.');
        render(true);
      },
    );
  },
  async of(b) {
    const { action, id } = b.dataset,
      run = async (x = {}) => {
        await api('POST', `/offers/${id}/actions`, { action, ...x });
        toast('Išsaugota.');
        render(true);
      };
    return action === 'counter'
      ? ask('Kita kaina', '<label>Jūsų kaina, €<input name="amount" inputmode="decimal" required></label>', 'Siūlyti', v =>
          run({ amountCents: euros(v.amount) }),
        )
      : run();
  },
  async 'rm-cart'(b) {
    await api('DELETE', '/cart/' + b.dataset.id);
    render(true);
  },
  order(b) {
    const a = b.dataset.action,
      { o } = state.view,
      run = async (f = {}) => {
        await api('POST', `/orders/${o.id}/actions`, { action: a, ...f });
        toast('Užsakymas atnaujintas.');
        render(true);
      };
    if (a === 'ship' && o.shipment) return run();
    if (a === 'ship')
      return ask(
        'Siuntos duomenys',
        `<label>Vežėjas<input name="carrier" required minlength="2" maxlength="40" placeholder="Pvz., paštomatų tinklo pavadinimas"></label><label>Sekimo kodas<input name="tracking" required minlength="3" maxlength="60" autocapitalize="characters"></label>`,
        'Pažymėti išsiųstu',
        run,
      );
    if (a === 'dispute')
      return ask(
        o.payRequired ? 'Kokia problema?' : 'Pretenzija',
        area('Kas negerai? <small>Bent 10 simbolių</small>', 'reason', 10),
        'Pateikti',
        run,
      );
    if (a === 'accept') return run();
    ask(
      { reject: 'Atmesti užklausą?', cancel: 'Atšaukti užsakymą?', confirm: 'Ar prekę tikrai gavote?' }[a],
      `<p>${{ reject: 'Pirkėjas gaus pranešimą.', cancel: `Kita pusė gaus pranešimą, o prekė vėl bus laisva.${o.payment?.status === 'paid' ? ' Pinigai bus grąžinti pirkėjui.' : ''}`, confirm: `Užsakymas bus užbaigtas, pretenzijos pateikti nebegalėsite.${o.payment ? ' Pinigai bus pervesti pardavėjui.' : ''}` }[a]}</p>`,
      'Patvirtinti',
      () => run(),
    );
  },
  withdraw() {
    const { o } = state.view;
    ask(
      'Sutarties atsisakymas',
      `${field('Vardas ir pavardė', 'name', '', 'required minlength="3" maxlength="120" autocomplete="name"')}<dl><dt>Užsakymas</dt><dd>${esc(o.title)}, ${eur(o.priceCents)}</dd><dt>Pardavėjas</dt><dd>${esc(o.otherName)}</dd><dt>Patvirtinimas</dt><dd>${esc(state.me.email)}</dd></dl><p class="small mute">Patvirtinus, jūsų pareiškimas su data ir laiku bus išsiųstas jums ir pardavėjui.</p>`,
      'Patvirtinti sutarties atsisakymą',
      async f => {
        await api('POST', `/orders/${o.id}/withdraw`, { ...f, confirm: true });
        toast('Atsisakymas pateiktas.');
        render(true);
      },
    );
  },
  'wd-settle'() {
    ask('Ar prekę gavote ir pinigus grąžinote?', '<p>Pirkėjas gaus pranešimą, kad grąžinimas užbaigtas.</p>', 'Patvirtinti', async () => {
      await api('POST', `/orders/${state.view.o.id}/withdraw/settle`, {});
      toast('Išsaugota.');
      render(true);
    });
  },
  pay: () => payFor(state.view.o.id),
  issue(b) {
    const a = b.dataset.action,
      run = async (f = {}) => {
        await api('POST', `/orders/${state.view.o.id}/issue`, { action: a, ...f });
        toast('Išsaugota.');
        render(true);
      };
    if (a === 'return_sent')
      return ask(
        'Grąžinimo siunta',
        `<label>Vežėjas<input name="carrier" required minlength="2" maxlength="40"></label><label>Sekimo kodas<input name="tracking" required minlength="3" maxlength="60" autocapitalize="characters"></label>`,
        'Išsaugoti',
        run,
      );
    if (a === 'offer_partial')
      return ask(
        'Siūlyti grąžinti dalį',
        `<label>Kiek grąžintumėte, €<input name="amount" inputmode="decimal" required></label><p class="small mute">Prekės kaina ${eur(state.view.o.priceCents)}. Pirkėjui sutikus, prekė lieka jam, o likusi suma tenka jums.</p>`,
        'Siūlyti',
        f => run({ amountCents: euros(f.amount) }),
      );
    if (a === 'partial_decline') return run();
    const { partialCents } = state.view.o;
    if (a === 'partial_accept')
      return ask(
        `Sutinkate su ${eur(partialCents)}?`,
        '<p>Prekė liks jums, užsakymas bus užbaigtas. Dėl šios problemos daugiau grąžinti prašyti nebegalėsite.</p>',
        'Sutinku',
        () => run({ amountCents: partialCents }),
      );
    ask(
      { ask_return: 'Prašyti grąžinti prekę?', refund: 'Grąžinti visus pinigus be prekės?', return_ok: 'Ar prekę gavote atgal?' }[a],
      `<p>${{ ask_return: 'Pirkėjas išsiųs prekę savo lėšomis. Pinigai jam grįš, kai patvirtinsite, kad ją gavote.', refund: 'Prekė liks pirkėjui, o jam bus grąžinta visa sumokėta suma. Atšaukti nebus galima.', return_ok: 'Pirkėjui bus grąžinta visa sumokėta suma. Atšaukti nebus galima.' }[a]}</p>`,
      'Patvirtinti',
      () => run(),
    );
  },
  extend() {
    ask(
      'Prašyti daugiau laiko',
      '<p>Prašyti galima tik kartą. Terminas pasikeis, jei pirkėjas sutiks.</p><label>Kiek dar darbo dienų?<select name="days"><option>3</option><option>5</option></select></label>',
      'Prašyti',
      async f => {
        await api('POST', `/orders/${state.view.o.id}/extend`, { days: Number(f.days) });
        toast('Paklausėme pirkėjo.');
        render(true);
      },
    );
  },
  async 'extend-answer'(b) {
    await api('POST', `/orders/${state.view.o.id}/extend`, { ok: !!b.dataset.ok });
    toast(b.dataset.ok ? 'Terminas pratęstas.' : 'Terminas nepasikeitė.');
    render(true);
  },
  async shipment() {
    await api('POST', `/orders/${state.view.o.id}/shipment`, {});
    toast('Siunta sukurta.');
    render(true);
  },
  async 'sim-ship'() {
    await api('POST', '/sandbox/shipments/' + state.view.o.id, {});
    render(true);
  },
  async 'sim-pay'(b) {
    const r = await api('POST', '/sandbox/payments/' + state.view.payId, { ok: !!b.dataset.ok });
    toast(b.dataset.ok ? 'Bandomasis mokėjimas pavyko.' : 'Bandomasis mokėjimas nepavyko. Galite bandyti dar kartą.');
    nav('uzsakymas/' + r.orderId, true);
  },
  reply(b) {
    ask('Atsakymas į atsiliepimą', area('Atsakymas', 'text', 1), 'Paskelbti', async f => {
      await api('POST', `/reviews/${b.dataset.id}/reply`, f);
      render(true);
    });
  },
};
