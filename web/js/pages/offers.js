// Kainos pasiūlymai.
import { api } from '../api.js';
import { esc, eur, when } from '../format.js';
import { OFFER_STATUS } from '../shared.js';
import { H } from '../state.js';
import { act, empty, go, page, pic } from '../ui.js';

export default {
  async pasiulymai(_, sp) {
    const side = sp.get('side') === 'seller' ? 'seller' : 'buyer',
      d = await api('GET', '/offers?side=' + side),
      N = { accept: 'Priimti', counter: 'Siūlyti kitą', decline: 'Atmesti', withdraw: 'Atsiimti' };
    return () =>
      page(
        `<h1>Kainos pasiūlymai</h1><nav class="seg" aria-label="Pasiūlymų rūšis"><a href="${H}pasiulymai" data-go="pasiulymai"${side === 'buyer' ? ' aria-current="page"' : ''}>Mano</a><a href="${H}pasiulymai?side=seller" data-go="pasiulymai?side=seller"${side === 'seller' ? ' aria-current="page"' : ''}>Gauti</a></nav>${d.items.length ? `<div class="list">${d.items.map(o => `<div class="li offer">${pic(o)}<div>${go('skelbimas/' + o.listingId, `<b>${esc(o.title)}</b>`)}<div><b>${eur(o.amountCents)}</b> <span class="mute">iš ${eur(o.priceCents)}</span></div><div class="small mute">${esc(o.otherName)}. ${OFFER_STATUS[o.status]}${['pending', 'countered', 'accepted'].includes(o.status) ? ` iki ${when(o.expiresAt)}` : ''}</div></div><div class="row">${o.status === 'accepted' && side === 'buyer' ? go('skelbimas/' + o.listingId, 'Pirkti', 'b') : ''}${o.chat ? go('pokalbis/' + o.chat, 'Pokalbis', 'b alt') : ''}${o.actions.map(a => act('of', N[a], a === 'accept' ? 'b' : 'b alt', `data-id="${o.id}" data-action="${a}" data-from="${o.amountCents}"`)).join('')}</div></div>`).join('')}</div>` : empty(side === 'buyer' ? 'Dar nesiūlėte savo kainos.' : 'Pasiūlymų dar negavote.', '', 'verslui')}`,
        'narrow',
      );
  },
};
