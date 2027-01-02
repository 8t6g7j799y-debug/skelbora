// Užsakymai ir bandomasis mokėjimas.
import { icon } from '../art.js';
import { api, features } from '../api.js';
import { day, dayShort, esc, eur, stars, when, phoneLink } from '../format.js';
import { CLAIMS, DELIVERY, EVENTS, ORDER_NEEDS, PAYMENT_STATUS, partialFee } from '../shared.js';
import { DEMO, H, state } from '../state.js';
import { TEST, act, empty, go, moreBtn, page, pic, tone, revPics } from '../ui.js';

/** Pervedus rodoma tai, ką gauna pardavėjas, o ne visa pirkėjo sumokėta suma. */
const toSeller = o =>
  ['release_pending', 'released'].includes(o.payment.status) ? o.priceCents - (o.partialState === 'accepted' ? o.partialCents : 0) : null;
const partialBack = o => partialFee(o.partialCents, o.priceCents, o.protectionCents ?? 0);

const dot = n => (n ? ` <span class="dot">${n}</span><span class="sr"> laukia veiksmo</span>` : '');
/** Terminas prie užsakymo sąraše: iki kada reikia ką nors padaryti. */
const until = o =>
  o.needs === 'ship' && o.shipBy
    ? ` iki ${dayShort(new Date(o.shipBy) - 1000)}`
    : o.needs === 'pay' && o.payBy
      ? ` iki ${when(o.payBy)}`
      : o.needs === 'check' && o.completeBy
        ? ` iki ${when(o.completeBy)}`
        : '';

const NEGATIVE = ['reject', 'cancel', 'dispute'];

export default {
  async uzsakymai(_, sp) {
    const first = await api('GET', '/orders?side=' + (sp.get('side') === 'seller' ? 'seller' : 'buyer')),
      // Iš meniu atidaroma ta pusė, kurioje laukia darbas.
      turn = !sp.has('side') && !first.needs?.buyer && first.needs?.seller,
      side = turn || sp.get('side') === 'seller' ? 'seller' : 'buyer',
      d = turn ? await api('GET', '/orders?side=seller') : first,
      row = o =>
        `<a class="li" href="${H}uzsakymas/${o.id}" data-go="uzsakymas/${o.id}">${pic(o)}<div><b>${esc(o.title)}</b><div>${eur(o.priceCents)}${o.quantity > 1 ? `, ${o.quantity} vnt.` : ''}</div><div class="mute small">${side === 'buyer' ? 'Pardavėjas' : 'Pirkėjas'}: ${esc(o.otherName)}</div></div>${o.needs ? `<span class="need">${ORDER_NEEDS[o.needs]}${until(o)}</span>` : tone(o.status, o.unpaid, o.payRequired)}</a>`;
    return () =>
      page(
        `<h1>Užsakymai</h1><nav class="seg" aria-label="Užsakymų rūšis"><a href="${H}uzsakymai?side=buyer" data-go="uzsakymai?side=buyer"${side === 'buyer' ? ' aria-current="page"' : ''}>Perku${dot(d.needs?.buyer)}</a><a href="${H}uzsakymai?side=seller" data-go="uzsakymai?side=seller"${side === 'seller' ? ' aria-current="page"' : ''}>Parduodu${dot(d.needs?.seller)}</a></nav>
      ${d.items.length ? `<div class="list" id="results">${d.items.map(row).join('')}</div>${moreBtn(d, '/orders?side=' + side, row)}` : empty(side === 'buyer' ? 'Pirkimų dar neturite.' : 'Pirkimo užklausų dar negavote.', side === 'buyer' ? go('paieska', 'Naršyti skelbimus', 'b') : go('ikelti', 'Įdėti skelbimą', 'b'), 'elektronika')}`,
        'narrow',
      );
  },
  async uzsakymas(id) {
    const [fs, { order: o }] = await Promise.all([features(), api('GET', '/orders/' + id)]),
      T = {
        accept: 'Priimti užsakymą',
        reject: 'Atmesti',
        ship: 'Pažymėti išsiųstu',
        cancel: 'Atšaukti užsakymą',
        confirm: o.payRequired ? (o.status === 'disputed' ? 'Problemos nebėra' : 'Viskas gerai') : 'Patvirtinti, kad gavau',
        dispute: o.payRequired ? 'Turiu problemą' : 'Pateikti pretenziją',
      };
    const tip = {
      'pending-buyer': 'Laukiame, kol pardavėjas atsakys.',
      'pending-seller': 'Pirkėjas laukia jūsų atsakymo.',
      'accepted-buyer':
        o.delivery === 'pickup' ? 'Susitarkite su pardavėju dėl atsiėmimo. Gavę prekę patvirtinkite.' : 'Pardavėjas ruošia siuntą.',
      'accepted-seller': o.delivery === 'pickup' ? 'Susitarkite su pirkėju dėl atsiėmimo.' : 'Išsiųskite prekę ir įveskite sekimo kodą.',
      'shipped-buyer': 'Gavę prekę patikrinkite ją ir patvirtinkite gavimą.',
      'shipped-seller': 'Laukiame, kol pirkėjas patvirtins gavimą.',
      'disputed-buyer': 'Pretenziją nagrinėja administracija.',
      'disputed-seller': 'Pretenziją nagrinėja administracija.',
    }[`${o.status}-${o.side}`];
    const w = o.withdrawal,
      wd = w
        ? `<section class="buy stack"><h2>Sutarties atsisakymas</h2><p>${w.status === 'settled' ? 'Grąžinimas užbaigtas.' : o.side === 'buyer' ? 'Atsisakymą gavome, patvirtinimas išsiųstas jūsų el. paštu. Susitarkite su pardavėju dėl prekės grąžinimo.' : 'Pirkėjas atsisakė sutarties. Gavę prekę atgal, patvirtinkite.'}</p><p class="small mute">Pateikta ${when(w.createdAt)}. ${esc(w.statement)}</p>${w.status === 'declared' && o.side === 'seller' ? `<p class="small">${o.status === 'completed' ? 'Pinigus pirkėjui turite grąžinti patys, tada patvirtinkite.' : 'Patvirtinus, platformoje laikomi pinigai grąžinami pirkėjui.'}</p><div>${act('wd-settle', 'Prekė ir pinigai grąžinti')}</div>` : ''}</section>`
        : o.canWithdraw?.open
          ? `<section class="buy stack"><h2>Persigalvojote?</h2><p>Pirkote iš verslininko, todėl sutarties galite atsisakyti be priežasties per 14 dienų nuo prekės gavimo.${o.canWithdraw.until ? ` Paskutinė diena – ${day(new Date(o.canWithdraw.until) - 1000)}` : ''} Kai kurioms prekėms, pvz., greitai gendančioms ar pagamintoms pagal užsakymą, įstatymas numato išimtis.</p><div>${act('withdraw', 'Atsisakyti sutarties čia', 'b alt')}</div></section>`
          : '';
    const pay = o.payment,
      live = o.status === 'accepted',
      auto = o.autoShip && o.side === 'seller' && live && !o.unpaid;
    const till = d => day(new Date(d) - 1000),
      done = o.completeBy && o.status === 'shipped' && !o.withdrawn;
    const problem =
      o.payRequired &&
      o.status === 'disputed' &&
      (o.claim
        ? o.claim === 'returned'
          ? o.side === 'buyer'
            ? 'Siunta neatsiimta ir grįžta pardavėjui. Jam ją gavus, pinigai bus grąžinti.'
            : 'Siunta grįžta jums. Atsiėmę ją, patvirtinkite, tada pinigai grįš pirkėjui.'
          : o.side === 'buyer'
            ? `${CLAIMS[o.claim]}. Pranešimą gavome, sprendžia administracija.${o.claim === 'damaged' ? ' Prekės ir pakuotės neišmeskite, nuotraukas nusiųskite pokalbyje su pardavėju.' : ' Jei siunta atsirastų, paspauskite „Problemos nebėra“.'}`
            : `${CLAIMS[o.claim]}: apie tai pranešė pirkėjas. Sprendžia administracija. Išsaugokite siuntos kvitą ir prekės nuotraukas.`
        : o.returnState === 'contested'
          ? o.side === 'buyer'
            ? 'Pardavėjas nesutinka su grąžinta preke. Spręs administracija.'
            : 'Pranešėte, kad su grąžinta preke ne viskas gerai. Spręs administracija.'
          : o.returnState === 'sent'
            ? o.side === 'buyer'
              ? 'Kai pardavėjas gaus prekę atgal, pinigai bus grąžinti.'
              : o.returnBy
                ? `Grąžinta prekė pristatyta. Patikrinkite ją iki ${when(o.returnBy)}. Nieko nepranešus, pinigai bus grąžinti pirkėjui.`
                : 'Prekė keliauja atgal. Gavę ją patvirtinkite, tada pinigai grįš pirkėjui.'
            : o.partialState === 'offered'
              ? o.side === 'buyer'
                ? `Pardavėjas siūlo grąžinti ${eur(o.partialCents)}${partialBack(o) ? ` ir ${eur(partialBack(o))} pirkėjo apsaugos` : ''}. Prekė liktų jums, o užsakymas būtų užbaigtas.`
                : `Pasiūlėte grąžinti ${eur(o.partialCents)}. Laukiame, ar pirkėjas sutiks.`
              : o.returnState
                ? o.side === 'buyer'
                  ? o.returnShipment
                    ? `Priklijuokite etiketę ir išsiųskite prekę. Siuntimas (${eur(o.returnShipment.costCents)}) bus atimtas iš grąžinamos sumos.`
                    : o.returnPrice
                      ? `Pardavėjas prašo grąžinti prekę į paštomatą „${esc(o.returnTo)}“. Siuntimas ${eur(o.returnPrice)} bus atimtas iš grąžinamos sumos.`
                      : 'Pardavėjas prašo grąžinti prekę. Grąžinimo siuntą apmokate jūs. Išsiuntę įveskite sekimo kodą.'
                  : 'Laukiame, kol pirkėjas išsiųs prekę atgal.'
                : o.side === 'buyer'
                  ? 'Pardavėjas turi pasiūlyti sprendimą. Jei nesutarsite, spręs administracija.'
                  : `Pirkėjas pranešė apie problemą. Paprašykite grąžinti prekę${o.items?.length === 1 ? ', pasiūlykite grąžinti dalį pinigų' : ''} arba grąžinkite visus pinigus. Nesutarus spręs administracija.`);
    const hint = problem
      ? problem
      : live && o.payRequired && o.unpaid
        ? o.side === 'buyer'
          ? `Prekė rezervuota jums. Apmokėkite${o.payBy ? ` iki ${when(o.payBy)}, kitaip pirkimas bus atšauktas` : ', kad pardavėjas galėtų išsiųsti'}.`
          : 'Laukiame, kol pirkėjas apmokės. Iki tol prekės nesiųskite.'
        : done
          ? o.side === 'buyer'
            ? `Patikrinkite prekę iki ${when(o.completeBy)}. Jei iki tol nieko nepranešite, pinigai bus pervesti pardavėjui.`
            : `Pinigus gausite pirkėjui patvirtinus, bet ne vėliau kaip ${when(o.completeBy)}, jei jis nepraneš apie problemą.`
          : live && o.shipBy && o.side === 'buyer'
            ? `Apmokėta. Pardavėjas turi išsiųsti iki ${till(o.shipBy)}, kitaip pinigai bus grąžinti.`
            : auto && !o.shipment
              ? 'Apmokėta. Sukurkite siuntą ir atsispausdinkite etiketę.'
              : auto
                ? 'Priklijuokite etiketę, atiduokite siuntą ir pažymėkite išsiuntę.'
                : tip;
    const buttons = [
      live && o.payRequired && o.unpaid && o.side === 'buyer'
        ? act('pay', `Apmokėti ${eur(o.priceCents + o.shippingCents + (o.protectionCents ?? 0))}`)
        : '',
      auto && !o.shipment ? act('shipment', 'Sukurti siuntą') : '',
      o.shipment && o.side === 'seller' && live && !DEMO
        ? `<a class="b alt" href="/api/orders/${o.id}/label" target="_blank" rel="noopener">Atidaryti etiketę</a>`
        : '',
      ...(o.issue ?? []).map(a =>
        act(
          'issue',
          {
            ask_return: 'Prašyti grąžinti prekę',
            offer_partial: 'Siūlyti grąžinti dalį',
            partial_accept: `Sutinku su ${eur(o.partialCents ?? 0)}`,
            partial_decline: 'Nesutinku',
            refund: 'Grąžinti visus pinigus',
            return_ship: 'Sukurti grąžinimo siuntą',
            return_sent: o.returnShipment ? 'Išsiunčiau' : o.returnLocker ? 'Išsiųsiu pats' : 'Išsiunčiau atgal',
            return_ok: o.claim ? 'Atsiėmiau siuntą, grąžinti pinigus' : 'Gavau atgal, grąžinti pinigus',
            return_bad: 'Prekė grąžinta ne tokia',
          }[a],
          ['refund', 'offer_partial', 'partial_decline', 'return_bad'].includes(a) ||
            (a === 'return_sent' && o.returnLocker && !o.returnShipment)
            ? 'b alt'
            : 'b',
          `data-action="${a}"`,
        ),
      ),
      live && o.shipBy && !o.shipment && o.side === 'seller' && !o.extendState ? act('extend', 'Prašyti daugiau laiko', 'b alt') : '',
      ...o.actions
        .filter(a => !(a === 'ship' && auto && !o.shipment))
        // Pagrindinis veiksmas visada pirmas, atšaukimas – po jo.
        .sort((a, b) => NEGATIVE.includes(a) - NEGATIVE.includes(b))
        .map(a => act('order', T[a], NEGATIVE.includes(a) ? 'b red' : o.status === 'disputed' ? 'b alt' : 'b', `data-action="${a}"`)),
      o.returnShipment && o.side === 'buyer' && o.status === 'disputed' && !DEMO
        ? `<a class="b alt" href="/api/orders/${o.id}/label?back=1" target="_blank" rel="noopener">Atidaryti grąžinimo etiketę</a>`
        : '',
      fs.courier?.sandbox && o.returnShipment && o.status === 'disputed' && o.returnShipment.status !== 'delivered'
        ? act('sim-ship', 'Bandymas: kitas grąžinimo etapas', 'b alt', 'data-back="1"')
        : '',
      fs.courier?.sandbox && o.shipment && (o.status === 'shipped' || o.claim === 'lost') && o.shipment.status !== 'delivered'
        ? act('sim-ship', 'Bandymas: siunta neatsiimta', 'b alt', 'data-returning="1"')
        : '',
      fs.courier?.sandbox && o.shipment && (o.status === 'shipped' || o.claim === 'lost') && o.shipment.status !== 'delivered'
        ? act('sim-ship', 'Bandymas: kitas siuntos etapas', 'b alt')
        : '',
    ].filter(Boolean);
    return () => {
      state.view = { o };
      page(
        `<div class="row sp"><h1>${esc(o.title)}</h1>${tone(o.status, o.unpaid, o.payRequired)}</div><div class="buy stack"><span class="big">${eur(o.priceCents)}</span>${hint ? `<p><b>${hint}</b></p>` : ''}${live && o.shipBy && o.side === 'seller' ? `<p>Išsiųskite iki ${till(o.shipBy)} Vėluojant užsakymas atšaukiamas, o pinigai grąžinami pirkėjui.</p>` : ''}${live && o.extendState === 'asked' ? (o.side === 'buyer' ? `<div class="stack"><p>Pardavėjas prašo dar ${o.extendDays} darbo dienų.</p><div class="row">${act('extend-answer', 'Sutinku palaukti', 'b', 'data-ok="1"')}${act('extend-answer', 'Nesutinku', 'b alt')}</div></div>` : '<p>Laukiame, ar pirkėjas sutiks palaukti.</p>') : ''}${buttons.length ? `<div class="row acts2">${buttons.join('')}</div>` : ''}${o.shippingCents || o.protectionCents ? `<p class="small mute">Papildomai: ${[o.protectionCents && `pirkėjo apsauga ${eur(o.protectionCents)}`, o.shippingCents && `siuntimas ${eur(o.shippingCents)}`].filter(Boolean).join(', ')}${o.side === 'seller' ? ' (moka pirkėjas)' : ''}</p>` : ''}${pay?.refundCents ? `<p>Pirkėjui grąžinama dalis: ${eur(pay.refundCents)}</p>` : ''}${pay?.returnCents ? `<p>Už grąžinimo siuntą atimta: ${eur(pay.returnCents)}</p>` : ''}${o.compensation ? `<p><b>${o.compensation.status === 'done' ? 'Jums atlyginta' : 'Jums bus atlyginta'} už siuntą: ${eur(o.compensation.cents)}</b></p>` : ''}${pay ? `<p>${PAYMENT_STATUS[pay.status]}: ${eur(toSeller(o) ?? pay.amountCents - (pay.returnCents ?? 0))}${pay.payoutCents != null && ['paid', 'release_pending', 'released'].includes(pay.status) ? `. Jums tenka ${eur(pay.payoutCents)}${pay.feeCents ? `` : ''}` : ''}</p>` : ''}${o.payRequired && fs.payments?.test ? `<p>${TEST} Pinigai nejuda.</p>` : ''}</div>
      <dl><dt>${o.side === 'buyer' ? 'Pardavėjas' : 'Pirkėjas'}</dt><dd>${go('pardavejas/' + o.otherId, esc(o.otherName))}${o.buyerRating?.count ? ` ${stars(o.buyerRating.rating)} <span class="mute small">${o.buyerRating.rating} iš 5, įvertino pardavėjų: ${o.buyerRating.count}</span>` : ''}</dd>${o.quantity > 1 ? `<dt>Kiekis</dt><dd>${o.quantity} vnt.</dd>` : ''}${o.otherPhone ? `<dt>Telefonas</dt><dd>${phoneLink(o.otherPhone)}</dd>` : ''}<dt>Pristatymas</dt><dd>${DELIVERY[o.delivery]}</dd>${o.address ? `<dt>Adresas</dt><dd>${esc(o.address)}</dd>` : ''}${o.note ? `<dt>Pastaba</dt><dd class="pre">${esc(o.note)}</dd>` : ''}${o.carrier ? `<dt>Vežėjas</dt><dd>${esc(o.carrier)}</dd><dt>Sekimo kodas</dt><dd>${esc(o.tracking)} ${o.shipment ? '' : '<span class="mute small">(įvedė pardavėjas, netikrinta)</span>'}</dd>` : o.shipment ? `<dt>Sekimo kodas</dt><dd>${esc(o.shipment.tracking)}</dd>` : ''}</dl>
      <div class="row">${act('talk', o.side === 'buyer' ? 'Rašyti pardavėjui' : 'Rašyti pirkėjui', 'b alt')}${o.items?.length > 1 ? '' : go('skelbimas/' + o.listingId, 'Atidaryti skelbimą')}</div>${o.items?.length > 1 ? `<h2>Prekės</h2><div class="list">${o.items.map(i => `<div class="li plain">${go('skelbimas/' + i.listingId, `<b>${esc(i.title)}</b>`)}<span>${i.quantity} × ${eur(i.unitCents)}</span></div>`).join('')}</div>` : ''}${wd}${o.invoices?.length ? `<h2>Sąskaitos</h2><div class="row">${o.invoices.map(i => `<a class="b alt" href="/api/invoices/${i.id}" target="_blank" rel="noopener">${i.kind === 'credit' ? 'Kreditinė' : 'Sąskaita'} ${esc(i.series)}-${String(i.number).padStart(6, '0')}</a>`).join('')}</div>` : ''}<h2>Eiga</h2><ol class="steps">${o.events.map(e => `<li><b>${EVENTS[e.status]}</b> <span class="mute small">${when(e.createdAt)}, ${esc(e.actor)}</span>${e.detail ? `<p class="pre">${esc(e.detail)}</p>` : ''}</li>`).join('')}</ol>
      ${o.reviews.map(r => `<h2>${r.about === 'seller' ? 'Apie pardavėją' : 'Apie pirkėją'}</h2><p>${stars(r.rating)}</p><p class="pre">${esc(r.body)}</p>${revPics(r.images)}${r.reply ? `<p class="mute pre">Atsakymas: ${esc(r.reply)}</p>` : o.side === r.about ? `<div>${act('reply', 'Atsakyti', 'b alt', `data-id="${r.id}"`)}</div>` : ''}`).join('')}${o.canReview ? `<h2>${o.side === 'buyer' ? 'Kaip sekėsi?' : 'Įvertinkite pirkėją'}</h2><form class="stack" data-form="review"><fieldset><legend>Įvertinimas</legend><div class="rate">${[1, 2, 3, 4, 5].map(n => `<label>${n}<input type="radio" name="rating" value="${n}" required></label>`).join('')}</div></fieldset><label>Atsiliepimas <small>Nebūtina</small><textarea name="text" maxlength="1000"></textarea></label><div class="row"><label class="b alt pick">${icon('photo')}Pridėti nuotraukų<input type="file" id="rev-file" accept="image/*" multiple></label><span class="small mute">Nebūtina, iki 3</span></div><div class="revpics" id="rev-pics"></div><p class="err" role="alert"></p><div><button class="b">Paskelbti atsiliepimą</button></div></form>` : ''}`,
        'narrow',
      );
    };
  },
  async 'bandomasis-mokejimas'(id) {
    const p = await api('GET', '/sandbox/payments/' + id);
    return () => {
      state.view = { payId: id };
      page(
        `<h1>Bandomasis mokėjimas</h1><p>${TEST}</p><p>Čia vėliau atsidarys tikro mokėjimų partnerio langas. Dabar pinigai nejuda, banko ar kortelės duomenų neprašoma.</p><div class="buy stack"><p>${esc(p.title)}</p><span class="big">${eur(p.amountCents)}</span>${p.status === 'created' ? `<div class="row">${act('sim-pay', 'Imituoti sėkmingą', 'b', 'data-ok="1"')}${act('sim-pay', 'Imituoti nesėkmingą', 'b alt')}</div>` : `<p><b>${PAYMENT_STATUS[p.status]}</b></p>`}</div><p>${go('uzsakymas/' + p.orderId, 'Grįžti į užsakymą')}</p>`,
        'narrow',
      );
    };
  },
};
