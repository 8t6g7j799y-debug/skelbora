// Pirkimas, krepšelis, derybos ir užsakymo eiga.
import { api, features } from '../api.js';
import { esc, eur, euros, when } from '../format.js';
import { reloadChat } from '../pages/messages.js';
import { nav, needLogin, render } from '../router.js';
import { CLAIMS, DELIVERY, bundlePercent, bundlePrice, protectionFor } from '../shared.js';
import { state } from '../state.js';
import { TEST, area, ask, field, lockerField, phoneField, pic, shipPrice, toast } from '../ui.js';

export const payFor = async id => {
  const { url } = await api('POST', `/orders/${id}/pay`, {});
  return url.startsWith('/') ? nav(url.slice(1)) : location.assign(url);
};

/** Skelbimas perkant ar siūlant kainą. Pokalbyje jis paimamas tik paspaudus mygtuką. */
const listing = async () => (state.view.l ??= (await api('GET', '/listings/' + state.view.listingId)).listing);

const postcodeField = () =>
  state.feat?.courier?.askPostcode
    ? '<label>Jūsų pašto kodas<input name="postcode" inputmode="numeric" autocomplete="postal-code" required maxlength="8" placeholder="01103"></label>'
    : '';

export default {
  async buy() {
    if (needLogin()) return;
    const l = await listing(),
      [f, { last }] = await Promise.all([features(), api('GET', '/orders/last-delivery').catch(() => ({ last: null }))]),
      lockers = f.courier && l.delivery.includes('locker') ? (await api('GET', '/lockers')).items : [],
      agreed = l.offer?.status === 'accepted',
      unit = agreed ? l.offer.amountCents : l.priceCents,
      // Siunčiant galioja pirkėjo apsauga, todėl šie būdai pirmi, o parenkamas tas, kurį žmogus rinkosi pastarąjį kartą.
      ways = f.payments
        ? ['locker', 'courier', 'pickup'].filter(d => l.delivery.includes(d) && shipPrice(f, d, [{ parcel: l.parcel }]) !== null)
        : l.delivery,
      first = ways.includes(last?.delivery) ? last.delivery : ways[0],
      askLocker = lockerField(lockers, state.me.city, last?.lockerId);
    if (!ways.length) return toast('Šiai prekei dabar nėra galimo pristatymo būdo. Parašykite pardavėjui.');
    ask(
      'Pirkti dabar',
      `<div class="row mini">${pic({ image: l.images[0]?.url, category: l.category })}<p><b>${esc(l.title)}</b><br>${eur(unit)}${agreed ? ' (sutarta kaina)' : ''}</p></div>
      ${l.multi && !agreed ? `<label for="b-qty">Kiekis <small>Liko ${l.stock} vnt.</small></label><div class="qty"><button type="button" class="b alt" data-q="-1" aria-label="Mažiau">−</button><input name="quantity" id="b-qty" type="number" inputmode="numeric" min="1" max="${Math.min(999, l.stock)}" value="1" required><button type="button" class="b alt" data-q="1" aria-label="Daugiau">+</button></div>` : ''}
      <fieldset class="opts"><legend>Pristatymas</legend>${ways.map(d => `<label><input type="radio" name="delivery" value="${d}"${d === first ? ' checked' : ''} required><span>${DELIVERY[d]}</span><span class="mute">${f.courier && d !== 'pickup' ? eur(shipPrice(f, d, [{ parcel: l.parcel }]) ?? 0) : d === 'pickup' && f.payments ? 'be apsaugos' : ''}</span></label>`).join('')}</fieldset>
      ${lockers.length ? askLocker.replace('<label', '<label id="b-locker"') : ''}
      <label id="b-addr"><span id="b-addrt"></span><small>Pardavėjas matys tik po ${f.payments ? 'apmokėjimo' : 'užsakymo priėmimo'}</small><input name="address" maxlength="200" autocomplete="street-address" value="${esc(last?.address)}"></label>
      ${f.courier ? phoneField(last?.phone || state.me.phone, ' id="b-phone"') : ''}
      <details><summary>Pridėti pastabą pardavėjui</summary>${area('Pastaba', 'note', 0, 500)}</details><div id="b-sum" role="status"></div>${f.payments?.test ? `<p class="small">${TEST} Pinigai nebus nuskaityti.</p>` : ''}`,
      'Siųsti užklausą',
      async v => {
        const r = await api('POST', '/orders', {
          ...v,
          quantity: Number(v.quantity ?? 1),
          listingId: l.id,
          priceCents: unit,
          bundlePercent: agreed ? 0 : bundlePercent(Number(v.quantity ?? 1), l.bundle),
        });
        if (r.pay) return payFor(r.id);
        toast('Užklausa išsiųsta pardavėjui.');
        nav('uzsakymas/' + r.id);
      },
    );
    const $ = i => document.getElementById(i),
      form = $('b-sum').closest('form'),
      upd = () => {
        const d = form.elements.delivery.value,
          box = $('b-locker'),
          useBox = d === 'locker' && box,
          addr = d !== 'pickup' && !useBox,
          qty = Math.max(1, Number($('b-qty')?.value) || 1),
          cost = shipPrice(f, d, [{ parcel: l.parcel, quantity: qty }]),
          ship = cost ?? 0;
        if (box) {
          box.hidden = !useBox;
          box.querySelector('select').required = !!useBox;
        }
        if ($('b-phone')) {
          $('b-phone').hidden = d === 'pickup';
          form.elements.phone.required = d !== 'pickup';
        }
        $('b-addr').hidden = !addr;
        $('b-addr').querySelector('input').required = addr;
        $('b-addrt').textContent = d === 'locker' ? 'Kuris paštomatas?' : 'Pristatymo adresas';
        const each = agreed ? unit : bundlePrice(unit, bundlePercent(qty, l.bundle));
        const direct = f.payments && d !== 'pickup' && each * qty + ship > 0,
          prot = direct ? protectionFor(each * qty, f.fee) : 0,
          total = eur(each * qty + ship + prot);
        $('b-sum').innerHTML = direct
          ? `<dl class="sum"><dt>Prekė</dt><dd>${eur(each * qty)}</dd>${prot ? `<dt>Pirkėjo apsauga</dt><dd>${eur(prot)}</dd>` : ''}<dt>Siuntimas</dt><dd>${ship ? eur(ship) : 'Nemokamai'}</dd><dt><b>Iš viso</b></dt><dd><b>${total}</b></dd></dl><p class="small mute">Prekė bus rezervuota jums, apmokėti turėsite per 60 minučių.</p>`
          : '<p>Užklausa neįpareigoja mokėti. Dėl apmokėjimo susitarsite su pardavėju.</p>';
        form.querySelector('.go .b').disabled = cost === null;
        if (cost === null)
          $('b-sum').innerHTML = '<p class="err">Tiek prekių viena siunta netelpa. Sumažinkite kiekį arba pasirinkite kitą būdą.</p>';
        form.querySelector('h2').textContent = direct ? 'Pirkti dabar' : 'Pirkimo užklausa';
        form.querySelector('.go .b').textContent = cost === null ? 'Pirkti' : direct ? `Apmokėti ${total}` : 'Siųsti užklausą';
      };
    form.addEventListener('input', upd);
    form.addEventListener('click', e => {
      const n = Number(e.target.dataset.q);
      if (!n) return;
      const x = $('b-qty');
      x.value = Math.min(Number(x.max), Math.max(1, (Number(x.value) || 1) + n));
      upd();
    });
    upd();
  },
  async 'to-cart'() {
    if (needLogin()) return;
    await api('PUT', '/cart/' + state.view.l.id, { quantity: 1 });
    toast('Įdėta į krepšelį.');
    render(true);
  },
  async offer() {
    if (needLogin()) return;
    const l = await listing(),
      // Patogios sumos: didesnės suapvalinamos iki euro, mažesnės iki 10 ct.
      step = l.priceCents >= 2000 ? 100 : 10,
      quick = [...new Set([10, 15, 20].map(p => Math.round((l.priceCents * (100 - p)) / 100 / step) * step))].filter(
        x => x > 0 && x < l.priceCents,
      );
    ask(
      'Siūlyti kainą',
      `<p>${esc(l.title)}. Skelbimo kaina ${eur(l.priceCents)}.</p>${quick.length ? `<div class="row even" role="group" aria-label="Siūlomos sumos">${quick.map(x => `<button type="button" class="b alt" data-sum="${x}">${eur(x)}</button>`).join('')}</div>` : ''}<label>Jūsų kaina, €<input name="amount" id="of-sum" inputmode="decimal" required></label><p class="small mute">Pardavėjas atsakys per 72 valandas. Sutarta kaina galios 48 valandas.</p>`,
      'Siūlyti',
      async v => {
        const r = await api('POST', `/listings/${l.id}/offers`, { amountCents: euros(v.amount) });
        return state.view.chat ? reloadChat() : nav('pokalbis/' + r.chat);
      },
    );
    const box = document.getElementById('of-sum');
    box.form.addEventListener('click', e => {
      if (e.target.dataset.sum) box.value = (e.target.dataset.sum / 100).toFixed(2).replace('.', ',').replace(',00', '');
    });
  },
  async of(b) {
    const { action, id, from } = b.dataset,
      run = async (x = {}) => {
        await api('POST', `/offers/${id}/actions`, { action, ...x });
        if (state.view.chat) return reloadChat(); // pokytis matomas pokalbyje, o pranešimas uždengtų rašymo lauką
        toast('Išsaugota.');
        return render(true);
      };
    return action === 'counter'
      ? ask(
          'Kita kaina',
          `<label>Jūsų kaina, €${from ? ` <small>Daugiau nei ${eur(Number(from))}, bet mažiau nei skelbimo kaina</small>` : ''}<input name="amount" inputmode="decimal" required></label>`,
          'Siūlyti',
          v => run({ amountCents: euros(v.amount) }),
        )
      : run();
  },
  /** Pokalbis iš užsakymo puslapio. */
  async talk() {
    nav('pokalbis/' + (await api('POST', `/orders/${state.view.o.id}/conversation`, {})).id);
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
        (o.payRequired && o.delivery !== 'pickup'
          ? `<fieldset class="opts"><legend>Kas nutiko?</legend>${[
              ['item', 'Prekė neatitinka aprašymo'],
              ['damaged', CLAIMS.damaged],
              ...(o.lostFrom
                ? [
                    [
                      'lost',
                      new Date(o.lostFrom) <= new Date() ? 'Siuntos negavau' : `Siuntos negavau (galima pranešti nuo ${when(o.lostFrom)})`,
                    ],
                  ]
                : []),
              ['other', 'Kita problema'],
            ]
              .map(
                ([k, t], i) =>
                  `<label><input type="radio" name="kind" value="${k}"${i ? '' : ' checked'}${k === 'lost' && new Date(o.lostFrom) > new Date() ? ' disabled' : ''}><span>${t}</span></label>`,
              )
              .join('')}</fieldset>`
          : '') + area('Aprašykite <small>Bent 10 simbolių</small>', 'reason', 10),
        'Pateikti',
        f => run({ ...f, kind: f.kind === 'other' ? 'item' : f.kind }),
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
    if (a === 'return_sent' && state.view.o.returnShipment) return run();
    if (a === 'return_ship') {
      const { o } = state.view;
      return ask(
        'Grąžinimo siunta',
        `<p>Siunta keliaus į paštomatą „${esc(o.returnTo)}“. Siuntimas <b>${eur(o.returnPrice)}</b> bus atimtas iš jums grąžinamos sumos.</p>${phoneField(state.me.phone).replace('<input', '<input required')}${postcodeField()}`,
        'Sukurti siuntą',
        async f => {
          await api('POST', `/orders/${o.id}/return-shipment`, { ...f, costCents: o.returnPrice });
          toast('Siunta sukurta.');
          render(true);
        },
      );
    }
    if (a === 'return_bad')
      return ask(
        'Kas negerai su grąžinta preke?',
        `${area('Aprašykite <small>Bent 10 simbolių</small>', 'reason', 10)}<p class="small mute">Pinigai bus sustabdyti, kol nuspręs administracija. Nuotraukas nusiųskite pokalbyje.</p>`,
        'Pateikti',
        run,
      );
    if (a === 'ask_return' && state.view.o.canReturnLocker)
      return api('GET', '/lockers').then(({ items }) =>
        ask(
          'Prašyti grąžinti prekę?',
          `<p>Pasirinkite paštomatą, į kurį pirkėjas ją atsiųs. Siuntimą apmoka pirkėjas. Pinigai jam grįš, kai gausite prekę.</p>${lockerField(items, state.me.city)}`,
          'Prašyti grąžinti',
          run,
        ),
      );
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
    const { id } = state.view.o,
      code = postcodeField(),
      make = async (phone, postcode) => {
        await api('POST', `/orders/${id}/shipment`, { phone, postcode });
        toast('Siunta sukurta.');
        return render(true);
      };
    // Kurjeriui reikia ir siuntėjo numerio. Jei jis jau yra paskyroje, neklausiame.
    if (state.me.phone && !code) return make(state.me.phone);
    ask(
      code ? 'Siuntėjo duomenys' : 'Jūsų telefonas',
      `<p>Jų reikia kurjeriui, jei su siunta kas nors nutiktų. Pirkėjui nerodome.</p><label>Telefonas<input name="phone" type="tel" inputmode="tel" autocomplete="tel" required maxlength="20" placeholder="+370 612 34567" value="${esc(state.me.phone)}"></label>${code}`,
      'Sukurti siuntą',
      v => make(v.phone, v.postcode),
    );
  },
  async 'sim-ship'(b) {
    await api('POST', '/sandbox/shipments/' + state.view.o.id, { back: !!b.dataset.back, returning: !!b.dataset.returning });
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
