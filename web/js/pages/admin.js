// Administravimas.
import { api } from '../api.js';
import { day, esc, eur, when } from '../format.js';
import { PAYMENT_STATUS, SELLER_TYPES } from '../shared.js';
import { TEST, act, go, page } from '../ui.js';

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
      <h2>Pranešimai</h2><div class="list">${d.reports.map(r => `<div class="li plain"><div><b>${esc(r.reason)}</b>: ${go(r.listingId ? 'skelbimas/' + r.listingId : 'pardavejas/' + r.userId, esc(r.target))}<p class="pre">${esc(r.detail)}</p><span class="mute small">Pranešė ${esc(r.reporter)}, ${when(r.createdAt)}</span></div><div class="row">${act('adm-report', r.listingId ? 'Pašalinti skelbimą' : 'Patvirtinti', 'b', `data-id="${r.id}" data-up="1"`)}${act('adm-report', 'Atmesti', 'b alt', `data-id="${r.id}"`)}</div></div>`).join('') || '<p class="mute">Naujų pranešimų nėra.</p>'}</div>
      <h2>Ginčai</h2><div class="list">${d.disputes.map(o => `<div class="li plain"><div><b>${esc(o.title)}</b>, ${eur(o.priceCents)}<p class="pre">${esc(o.reason)}</p><span class="mute small">Pirkėjas ${esc(o.buyer)}, pardavėjas ${esc(o.seller)}. ${esc(o.carrier)} ${esc(o.tracking)}</span></div><div class="row">${act('adm-order', 'Pirkėjo naudai', 'b', `data-id="${o.id}" data-win="buyer"`)}${act('adm-order', 'Pardavėjo naudai', 'b alt', `data-id="${o.id}" data-win="seller"`)}</div></div>`).join('') || '<p class="mute">Atvirų ginčų nėra.</p>'}</div>
      ${d.money ? `<h2>Mokėjimai</h2>${d.money.test ? `<p>${TEST} Pinigai nejuda.</p>` : ''}<div class="list">${d.money.rows.map(m => `<div class="li plain"><span>${PAYMENT_STATUS[m.status]}: ${m.n}</span><b>${eur(m.sum)}</b></div>`).join('') || '<p class="mute">Mokėjimų dar nėra.</p>'}</div>${d.money.rows.some(m => m.status === 'released' && m.fees) ? `<p>Pirkėjų apsaugos mokesčiai už užbaigtus užsakymus: <b>${eur(d.money.rows.find(m => m.status === 'released').fees)}</b></p>` : ''}${d.money.waiting?.n ? `<p>Laukia, kol pardavėjai nurodys sąskaitą: ${d.money.waiting.n}, iš viso <b>${eur(d.money.waiting.sum)}</b></p>` : ''}${d.money.bank?.length ? `<h3>Banko ginčai</h3><div class="list">${d.money.bank.map(x => `<div class="li plain"><div><b>${esc(x.title)}</b>, ${eur(x.amountCents)}<br><span class="mute small">Pirkėjas ${esc(x.buyer)}, pardavėjas ${esc(x.seller)}. ${PAYMENT_STATUS[x.status]}</span></div><span class="tag ${x.chargeback === 'open' ? 'hot' : ''}">${x.chargeback === 'open' ? 'Laukiama banko' : 'Pralaimėtas'}</span></div>`).join('')}</div><p class="small mute">Įrodymus bankui pateikite „Stripe“ paskyroje iki ten nurodyto termino.</p>` : ''}${d.money.stuck.map(m => `<p class="err">Stringa mokėjimas ${m.id}: ${eur(m.amountCents)}, bandymų ${m.attempts}. ${esc(m.error)}</p>`).join('')}` : ''}
      ${d.stale.length ? `<h2>Užstrigę užsakymai</h2><p class="small mute">Išsiųsta, bet gavimas nepatvirtintas 14 dienų arba viena pusė apribota. Prieš spręsdami patikrinkite siuntos sekimą.</p><div class="list">${d.stale.map(o => `<div class="li plain"><div><b>${esc(o.title)}</b>, ${eur(o.priceCents)}<br><span class="mute small">Pirkėjas ${esc(o.buyer)}, pardavėjas ${esc(o.seller)}. ${esc(o.carrier)} ${esc(o.tracking)}${o.suspended ? '. Paskyra apribota' : ''}</span></div><div class="row">${act('adm-order', 'Pirkėjo naudai', 'b alt', `data-id="${o.id}" data-win="buyer"`)}${act('adm-order', 'Pardavėjo naudai', 'b alt', `data-id="${o.id}" data-win="seller"`)}</div></div>`).join('')}</div>` : ''}
      ${d.feedback.length ? `<h2>Bandytojų pastabos</h2><div class="list">${d.feedback.map(f => `<div class="li plain"><div>${f.task ? `<b>${esc(f.task)}</b>` : ''}<p class="pre">${esc(f.body)}</p><span class="mute small">${esc(f.author ?? 'Neprisijungęs')}, ${when(f.createdAt)}, ekranas ${esc(f.device)}</span></div>${act('fb-done', 'Atlikta', 'b alt', `data-id="${f.id}"`)}</div>`).join('')}</div>` : ''}
      <h2>Apeliacijos</h2><p class="small mute">Jei įmanoma, apeliaciją turėtų nagrinėti ne tas pats žmogus, kuris priėmė sprendimą.</p><div class="list">${d.appeals.map(a => `<div class="li plain"><div><b>${esc(a.author)}</b>: ${a.listingId ? go('skelbimas/' + a.listingId, esc(a.title)) : 'apribota paskyra'}<p class="pre">${esc(a.body)}</p>${a.removalReason ? `<span class="small mute">Pašalinimo motyvas: ${esc(a.removalReason)}</span>` : ''}</div><div class="row">${act('adm-appeal', 'Patenkinti', 'b', `data-id="${a.id}" data-up="1"`)}${act('adm-appeal', 'Atmesti', 'b alt', `data-id="${a.id}"`)}</div></div>`).join('') || '<p class="mute">Apeliacijų nėra.</p>'}</div>
      <h2>Naudotojai</h2><form class="row" data-form="adm-users"><div style="flex:1;min-width:180px"><input name="q" type="search" aria-label="Vardas arba el. paštas" placeholder="Vardas arba el. paštas"></div><button class="b alt">Ieškoti</button></form><div class="list" id="users">${userRows(u.items)}</div>
      <h2>Veiksmų žurnalas</h2><div class="list">${d.log.map(a => `<div class="li plain"><div><b>${esc(a.action)}</b>: ${esc(a.target)}<p>${esc(a.reason)}</p></div><span class="mute small">${esc(a.admin)}, ${when(a.createdAt)}</span></div>`).join('') || '<p class="mute">Įrašų dar nėra.</p>'}</div>`);
    };
  },
};
