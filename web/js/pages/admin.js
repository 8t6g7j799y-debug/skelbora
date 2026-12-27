// Administravimas.
import { api } from '../api.js';
import { day, esc, eur, when } from '../format.js';
import { DELIVERY, EVENTS, PAYMENT_STATUS, REVIEW_FLAGS, SELLER_TYPES } from '../shared.js';
import { state } from '../state.js';
import { TEST, act, empty, go, page, pic } from '../ui.js';

export const userRows = us =>
  us
    .map(
      u =>
        `<div class="li plain"><div><b>${esc(u.name)}</b> <span class="mute">${esc(u.email)}</span><div class="small mute">${SELLER_TYPES[u.sellerType]}, nuo ${day(u.createdAt)}</div></div>${u.role === 'admin' ? '<span class="tag">Administratorius</span>' : act('adm-user', u.status === 'active' ? 'Apriboti' : 'Atkurti', u.status === 'active' ? 'b red' : 'b alt', `data-id="${u.id}" data-to="${u.status === 'active' ? 'suspended' : 'active'}"`)}</div>`,
    )
    .join('') || '<p class="mute">Nieko nerasta.</p>';

export default {
  async admin() {
    const [d, u] = await Promise.all([api('GET', '/admin/overview'), api('GET', '/admin/users')]);
    return () => {
      page(`<h1>Administravimas</h1><div class="nums">${[
        ['users', 'naudotojai'],
        ['listings', 'aktyvūs skelbimai'],
        ['completed', 'užbaigti užsakymai'],
        ['reports', 'nauji pranešimai'],
        ['disputes', 'atviri ginčai'],
        ['appeals', 'apeliacijos'],
      ]
        .map(([k, t]) => `<div><b>${d.counts[k]}</b>${t}</div>`)
        .join('')}</div>
      <div class="row">${go('tikrinti', `Tikrinti skelbimus (${d.counts.queue})`, d.counts.queue ? 'b' : 'b alt')}${go('nuotraukos', `Naujos nuotraukos (${d.counts.photos})`, 'b alt')}</div>
      <h2>Pranešimai</h2><div class="list">${d.reports.map(r => `<div class="li plain"><div><b>${esc(r.reason)}</b>: ${go(r.listingId ? 'skelbimas/' + r.listingId : 'pardavejas/' + r.userId, esc(r.target))}<p class="pre">${esc(r.detail)}</p><span class="mute small">Pranešė ${esc(r.reporter)}, ${when(r.createdAt)}</span></div><div class="row">${act('adm-report', r.listingId ? 'Pašalinti skelbimą' : 'Patvirtinti', 'b', `data-id="${r.id}" data-up="1"`)}${act('adm-report', 'Atmesti', 'b alt', `data-id="${r.id}"`)}</div></div>`).join('') || '<p class="mute">Naujų pranešimų nėra.</p>'}</div>
      <h2>Ginčai</h2><div class="list">${d.disputes.map(o => `<div class="li plain"><div><b>${esc(o.title)}</b>, ${eur(o.priceCents)}<p class="pre">${esc(o.reason)}</p><span class="mute small">Pirkėjas ${esc(o.buyer)}, pardavėjas ${esc(o.seller)}. ${esc(o.carrier)} ${esc(o.tracking)}</span></div><div class="row">${go('gincas/' + o.id, 'Peržiūrėti bylą', 'b alt')}${act('adm-order', 'Pirkėjo naudai', 'b', `data-id="${o.id}" data-win="buyer"`)}${act('adm-order', 'Pardavėjo naudai', 'b alt', `data-id="${o.id}" data-win="seller"`)}</div></div>`).join('') || '<p class="mute">Atvirų ginčų nėra.</p>'}</div>
      ${d.money ? `<h2>Mokėjimai</h2>${d.money.test ? `<p>${TEST} Pinigai nejuda.</p>` : ''}<div class="list">${d.money.rows.map(m => `<div class="li plain"><span>${PAYMENT_STATUS[m.status]}: ${m.n}</span><b>${eur(m.sum)}</b></div>`).join('') || '<p class="mute">Mokėjimų dar nėra.</p>'}</div>${d.money.rows.some(m => m.status === 'released' && m.fees) ? `<p>Pirkėjų apsaugos mokesčiai už užbaigtus užsakymus: <b>${eur(d.money.rows.find(m => m.status === 'released').fees)}</b></p>` : ''}${d.money.waiting?.n ? `<p>Laukia, kol pardavėjai nurodys sąskaitą: ${d.money.waiting.n}, iš viso <b>${eur(d.money.waiting.sum)}</b></p>` : ''}${d.money.bank?.length ? `<h3>Banko ginčai</h3><div class="list">${d.money.bank.map(x => `<div class="li plain"><div><b>${esc(x.title)}</b>, ${eur(x.amountCents)}<br><span class="mute small">Pirkėjas ${esc(x.buyer)}, pardavėjas ${esc(x.seller)}. ${PAYMENT_STATUS[x.status]}</span></div><span class="tag ${x.chargeback === 'open' ? 'hot' : ''}">${x.chargeback === 'open' ? 'Laukiama banko' : 'Pralaimėtas'}</span></div>`).join('')}</div><p class="small mute">Įrodymus bankui pateikite „Stripe“ paskyroje iki ten nurodyto termino.</p>` : ''}${d.money.stuck.map(m => `<p class="err">Stringa mokėjimas ${m.id}: ${eur(m.amountCents)}, bandymų ${m.attempts}. ${esc(m.error)}</p>`).join('')}` : ''}
      ${d.stale.length ? `<h2>Užstrigę užsakymai</h2><p class="small mute">Išsiųsta, bet gavimas nepatvirtintas 14 dienų arba viena pusė apribota. Prieš spręsdami patikrinkite siuntos sekimą.</p><div class="list">${d.stale.map(o => `<div class="li plain"><div><b>${esc(o.title)}</b>, ${eur(o.priceCents)}<br><span class="mute small">Pirkėjas ${esc(o.buyer)}, pardavėjas ${esc(o.seller)}. ${esc(o.carrier)} ${esc(o.tracking)}${o.suspended ? '. Paskyra apribota' : ''}</span></div><div class="row">${act('adm-order', 'Pirkėjo naudai', 'b alt', `data-id="${o.id}" data-win="buyer"`)}${act('adm-order', 'Pardavėjo naudai', 'b alt', `data-id="${o.id}" data-win="seller"`)}</div></div>`).join('')}</div>` : ''}
      ${d.feedback.length ? `<h2>Bandytojų pastabos</h2><div class="list">${d.feedback.map(f => `<div class="li plain"><div>${f.task ? `<b>${esc(f.task)}</b>` : ''}<p class="pre">${esc(f.body)}</p><span class="mute small">${esc(f.author ?? 'Neprisijungęs')}, ${when(f.createdAt)}, ekranas ${esc(f.device)}</span></div>${act('fb-done', 'Atlikta', 'b alt', `data-id="${f.id}"`)}</div>`).join('')}</div>` : ''}
      <h2>Apeliacijos</h2><p class="small mute">Jei įmanoma, apeliaciją turėtų nagrinėti ne tas pats žmogus, kuris priėmė sprendimą.</p><div class="list">${d.appeals.map(a => `<div class="li plain"><div><b>${esc(a.author)}</b>: ${a.listingId ? go('skelbimas/' + a.listingId, esc(a.title)) : 'apribota paskyra'}<p class="pre">${esc(a.body)}</p>${a.removalReason ? `<span class="small mute">Pašalinimo motyvas: ${esc(a.removalReason)}</span>` : ''}</div><div class="row">${act('adm-appeal', 'Patenkinti', 'b', `data-id="${a.id}" data-up="1"`)}${act('adm-appeal', 'Atmesti', 'b alt', `data-id="${a.id}"`)}</div></div>`).join('') || '<p class="mute">Apeliacijų nėra.</p>'}</div>
      <h2>Naudotojai</h2><form class="row" data-form="adm-users"><div style="flex:1;min-width:180px"><input name="q" type="search" aria-label="Vardas arba el. paštas" placeholder="Vardas arba el. paštas"></div><button class="b alt">Ieškoti</button></form><div class="list" id="users">${userRows(u.items)}</div>
      <h2>Veiksmų žurnalas</h2><div class="list">${d.log.map(a => `<div class="li plain"><div><b>${esc(a.action)}</b>: ${esc(a.target)}<p>${esc(a.reason)}</p></div><span class="mute small">${esc(a.admin)}, ${when(a.createdAt)}</span></div>`).join('') || '<p class="mute">Įrašų dar nėra.</p>'}</div>`);
    };
  },
  async tikrinti() {
    const { items } = await api('GET', '/admin/queue');
    return () =>
      page(
        `<p>${go('admin', 'Administravimas')}</p><h1>Tikrinti skelbimus</h1><p class="mute">Šie skelbimai matomi pirkėjams. Sistema tik pastebėjo ženklų, sprendžiate jūs.</p>${
          items.length
            ? `<div class="list">${items
                .map(
                  l =>
                    `<article class="rev">${pic(l)}<div class="stack"><div class="row" style="gap:6px">${l.flags.map(f => `<span class="tag hot">${REVIEW_FLAGS[f.k] ?? f.k}</span>`).join(' ')}</div><h2>${go('skelbimas/' + l.id, esc(l.title))}</h2><p><b>${eur(l.priceCents)}</b>, ${esc(l.city)}${l.flags
                      .map(f =>
                        f.mid
                          ? `. Panašūs kainuoja apie ${eur(f.mid)}`
                          : f.listing
                            ? `. ${go('skelbimas/' + f.listing, f.k === 'photo' ? 'Skelbimas su ta pačia nuotrauka' : 'Skelbimas su tuo pačiu tekstu')}`
                            : '',
                      )
                      .join(
                        '',
                      )}</p><p class="pre small">${esc(l.description)}</p><p class="small mute">${go('pardavejas/' + l.sellerId, esc(l.seller))}, narys nuo ${day(l.sellerSince)}, parduota: ${l.sold}, pašalinta skelbimų: ${l.removed}</p><div class="row">${act('adm-ok', 'Tinka', 'b', `data-id="${l.id}"`)}${act('adm-remove', 'Pašalinti skelbimą', 'b red', `data-id="${l.id}"`)}${act('adm-user', 'Apriboti pardavėją', 'b alt', `data-id="${l.sellerId}" data-to="suspended"`)}</div></div></article>`,
                )
                .join('')}</div>`
            : empty('Eilė tuščia. Įtartinų skelbimų nėra.', '', '')
        }`,
        'narrow',
      );
  },
  async nuotraukos() {
    const { items } = await api('GET', '/admin/photos');
    return () => {
      state.view = { photos: items.map(i => i.id) };
      page(
        `<p>${go('admin', 'Administravimas')}</p><h1>Naujos nuotraukos</h1>${
          items.length
            ? `<p class="mute">Pašalinkite netinkamas, tada paspauskite „Kitos tinka“.</p><div class="grid">${items
                .map(
                  i =>
                    `<div class="stack"><div class="pic"><img src="${esc(i.url)}" alt="${esc(i.title)}"></div><div class="small">${go('skelbimas/' + i.listingId, esc(i.title))}<br><span class="mute">${esc(i.seller)}</span></div><div>${act('adm-photo', 'Pašalinti', 'b alt', `data-id="${i.id}"`)}</div></div>`,
                )
                .join('')}</div><div>${act('adm-seen', 'Kitos tinka')}</div>`
            : empty('Visos nuotraukos peržiūrėtos.', '', '')
        }`,
      );
    };
  },
  async gincas(id) {
    const d = await api('GET', '/admin/orders/' + id),
      o = d.order,
      who = (t, u) =>
        `<dt>${t}</dt><dd>${go('pardavejas/' + u.id, esc(u.name))}<br><span class="mute small">Narys nuo ${day(u.createdAt)}, užbaigta: ${u.completed}, ginčų: ${u.disputes}, iš jų pinigai grąžinti pirkėjui: ${u.refunded}</span></dd>`;
    return () =>
      page(
        `<p>${go('admin', 'Administravimas')}</p><h1>Ginčas: ${esc(o.title)}</h1><div class="buy stack"><span class="big">${eur(o.priceCents)}</span><p class="pre">${esc(o.reason)}</p>${d.payment ? `<p>${PAYMENT_STATUS[d.payment.status]}: ${eur(d.payment.amountCents)}</p>` : ''}<div class="row">${act('adm-order', 'Pirkėjo naudai', 'b', `data-id="${o.id}" data-win="buyer"`)}${act('adm-order', 'Pardavėjo naudai', 'b alt', `data-id="${o.id}" data-win="seller"`)}</div></div>
        <dl>${who('Pirkėjas', d.buyer)}${who('Pardavėjas', d.seller)}<dt>Pristatymas</dt><dd>${DELIVERY[o.delivery]}${o.tracking ? `, ${esc(o.carrier)} ${esc(o.tracking)}` : ''}</dd></dl>
        ${d.photos.length ? `<h2>Skelbimo nuotraukos</h2><div class="thumbs">${d.photos.map(u => `<a href="${esc(u)}" target="_blank" rel="noopener"><img src="${esc(u)}" alt="Skelbimo nuotrauka"></a>`).join('')}</div>` : ''}
        <h2>Eiga</h2><ol class="steps">${d.events.map(e => `<li><b>${EVENTS[e.status] ?? e.status}</b> <span class="mute small">${when(e.createdAt)}, ${esc(e.actor)}</span>${e.detail ? `<p class="pre">${esc(e.detail)}</p>` : ''}</li>`).join('')}</ol>
        <h2>Susirašinėjimas</h2><p class="small mute">Matomas tik kol ginčas atviras. Peržiūra įrašyta į veiksmų žurnalą.</p><div class="chat">${d.messages.map(m => `<div class="msg ${m.fromBuyer ? '' : 'me'}"><b class="small">${esc(m.fromBuyer ? d.buyer.name : d.seller.name)}</b><br>${m.image ? `<img src="${m.url ? esc(m.url) : `/api/admin/orders/${o.id}/images/${m.id}`}" alt="Nuotrauka pokalbyje">` : esc(m.body)}<time>${when(m.createdAt)}</time></div>`).join('') || '<p class="mute">Šalys nesusirašinėjo.</p>'}</div>`,
        'narrow',
      );
  },
};
