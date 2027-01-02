// Žinutės. Derybos ir pirkimas veikia tame pačiame pokalbyje.
import { api, refreshMe } from '../api.js';
import { icon } from '../art.js';
import { esc, eur, when } from '../format.js';
import { LISTING_STATUS, ORDER_NEEDS, ORDER_STATUS, fold, riskOf } from '../shared.js';
import { DEMO, H, state } from '../state.js';
import { act, avatar, empty, go, page, pic, safePrice } from '../ui.js';

const stateOf = o => (o.paid ? 'apmokėtas' : ORDER_STATUS[o.status].toLowerCase());
/** Kas toliau: užsakymas, atsakymas į pasiūlymą arba pirkimas. */
function dealBar({ side, listing: l, order: o, offer: of, canBuy, canOffer }) {
  if (o?.open)
    return `<p>Užsakymas: <b>${ORDER_NEEDS[o.needs] ?? stateOf(o)}</b></p><div class="row acts">${go('uzsakymas/' + o.id, 'Atidaryti užsakymą', o.needs ? 'b' : 'b alt')}</div>`;
  const N = {
      accept: 'Sutinku',
      counter: 'Siūlyti kitą',
      decline: 'Nesutinku',
      withdraw: of?.status === 'accepted' ? 'Atsisakyti' : 'Atsiimti',
    },
    answer = (of?.actions ?? []).map(a =>
      act('of', N[a], a === 'accept' ? 'b' : 'b alt', `data-id="${of.id}" data-action="${a}" data-from="${of.amountCents}"`),
    ),
    price = of && `<b>${eur(of.amountCents)}</b>`,
    till = of && `iki ${when(of.expiresAt)}`;
  if (of?.status === 'accepted') {
    if (canBuy) answer.unshift(act('buy', `Pirkti už ${eur(of.amountCents)}`));
    const safe = side === 'buyer' && safePrice({ ...l, priceCents: of.amountCents });
    return `<p>Sutarta kaina ${price}, galioja ${till}.${safe ? ` <span class="small mute">Su pirkėjo apsauga ${eur(safe)}, be siuntimo.</span>` : side === 'seller' ? ' Laukiama, kol pirkėjas nupirks.' : ''}</p>${answer.length ? `<div class="row acts">${answer.join('')}</div>` : ''}`;
  }
  if (of) {
    const theirs = (of.status === 'pending') === (side === 'seller');
    return `<p>${theirs ? `${side === 'seller' ? 'Pirkėjas' : 'Pardavėjas'} siūlo ${price} <span class="mute">vietoj ${eur(l.priceCents)}</span>. Atsakykite ${till}.` : `Jūsų pasiūlymas ${price} laukia atsakymo ${till}.`}</p><div class="row acts">${answer.join('')}</div>`;
  }
  const btns = [canOffer && act('offer', 'Siūlyti kainą', 'b alt'), canBuy && act('buy', 'Pirkti')].filter(Boolean);
  return (
    (o ? `<p class="small">Ankstesnis užsakymas: ${stateOf(o)}. ${go('uzsakymas/' + o.id, 'Atidaryti')}</p>` : '') +
    (btns.length ? `<div class="row acts">${btns.join('')}</div>` : '')
  );
}

/** Dažniausios frazės. Paspaudus tekstas įrašomas į laukelį, o siunčia pats žmogus. */
export const QUICK = {
  buyer: ['Ar dar turite?', 'Ar galite atsiųsti daugiau nuotraukų?', 'Kokie išmatavimai?', 'Kur galima atsiimti?'],
  seller: ['Taip, dar turiu', 'Atsiimti galima šiandien', 'Galiu išsiųsti rytoj', 'Kaina galutinė'],
  sold: ['Deja, jau parduota'],
};
export const quickChips = list => list.map(t => `<button type="button" class="chip" data-act="quick">${t}</button>`).join('');
/** Rodoma tik tada, kai atsakymo laukia kita pusė ir dar nepradėta rašyti. */
export function drawQuick() {
  const box = document.getElementById('quick'),
    input = document.querySelector('.send textarea'),
    d = state.view.chatData;
  if (!box || !d) return;
  const last = d.messages.at(-1),
    list =
      d.side === 'seller'
        ? QUICK[['sold', 'removed'].includes(d.listing.status) ? 'sold' : 'seller']
        : d.listing.status === 'active'
          ? QUICK.buyer
          : [];
  box.hidden = !!input.value || !!last?.mine || last?.kind === 'offer' || !list.length;
  if (!box.hidden && !box.innerHTML) box.innerHTML = quickChips(list);
}

const drafts = new Map();
/** Neišsiųstas tekstas lieka, jei žmogus trumpam pažiūri skelbimą. Laikomas tik atmintyje. */
export const chatDraft = (id, text) => (text === undefined ? (drafts.get(id) ?? '') : drafts.set(id, text));

export function drawChat(d) {
  const ms = d.messages,
    l = d.listing,
    top = `${pic(l)}<span><b class="ell">${esc(l.title)}</b><span>${eur(l.priceCents)}${l.status === 'active' ? '' : ` <span class="tag">${LISTING_STATUS[l.status]}</span>`}</span></span>`,
    bar = dealBar(d),
    put = (id, html) => {
      const e = document.getElementById(id);
      if (e.dataset.key !== html) e.innerHTML = e.dataset.key = html; // nepasikeitusių mygtukų neliečiame, kad nedingtų pasirinktas
    };
  state.view.chatData = d;
  drawQuick();
  state.view.l = null; // pirkimo langas pasiims naujausius skelbimo duomenis
  put('talk-item', top);
  put('deal', bar);
  document.getElementById('deal').hidden = !bar;
  const warn = m => {
    const w = m.mine || m.image || m.kind === 'offer' ? '' : riskOf(m.body, location.host);
    return w && `<p class="warn">${icon('bell')}<span><b>Būkite atsargūs.</b> ${w}</span></p>`;
  };
  const key = ms.at(-1)?.id ?? 'empty';
  if (key === state.view.last) return;
  state.view.last = key;
  document.getElementById('chat').innerHTML =
    ms
      .map(
        m =>
          `<div class="msg ${m.mine ? 'me' : ''} ${m.kind === 'offer' ? 'deal' : ''}">${m.image ? `<img src="${m.url ? esc(m.url) : `/api/messages/${m.id}/image`}" alt="Nuotrauka pokalbyje">` : esc(m.body)}<time>${when(m.createdAt)}</time></div>${warn(m)}`,
      )
      .join('') || '<p class="mute">Žinučių dar nėra. Parašykite pirmą.</p>';
  const end = () => scrollTo(0, document.body.scrollHeight);
  end();
  document.querySelectorAll('#chat img').forEach(i => {
    i.onload = end;
  });
}
/** Atnaujina atidarytą pokalbį, nepaliesdama pradėtos rašyti žinutės. */
export async function reloadChat() {
  const { id } = state.view,
    d = await api('GET', '/conversations/' + id);
  if (state.view.id === id && document.getElementById('chat')) drawChat(d);
}

/** Ilgoje žinutėje parodo vietą, kurioje rastas žodis. */
const around = (text, q) => {
  const at = q ? fold(text).indexOf(fold(q)) : -1;
  return at > 25 ? '…' + text.slice(text.indexOf(' ', at - 20) + 1) : text;
};

export default {
  async zinutes(_, sp) {
    const q = (sp.get('q') ?? '').trim(),
      kind = ['perku', 'parduodu', 'archyvas'].includes(sp.get('kuris')) ? sp.get('kuris') : '',
      d = await api('GET', `/conversations?${new URLSearchParams({ ...(kind && { kind }), ...(q && { q }) })}`),
      n = d.counts,
      chip = (k, t) =>
        `<a class="chip" href="${H}zinutes${k && '?kuris=' + k}" data-go="zinutes${k && '?kuris=' + k}"${k === kind && !q ? ' aria-current="page"' : ''}>${t}</a>`,
      any = n.perku + n.parduodu > 0;
    return () =>
      page(
        `<h1>Žinutės</h1>${
          any
            ? `<form class="row chatfind" data-form="chats" role="search"><input type="search" name="q" value="${esc(q)}" maxlength="60" placeholder="Vardas, prekė ar žodis" aria-label="Ieškoti žinutėse"><button class="b alt">Ieškoti</button></form>${n.archyvas || (n.perku && n.parduodu) ? `<nav class="chips subs" aria-label="Pokalbių rūšis">${chip('', 'Visi')}${n.perku ? chip('perku', 'Perku') : ''}${n.parduodu ? chip('parduodu', 'Parduodu') : ''}${n.archyvas ? chip('archyvas', `Archyvas <span>${n.archyvas}</span>`) : ''}</nav>` : ''}`
            : ''
        }${q ? `<p class="small mute">Ieškota „${esc(q)}“, rasta pokalbių: ${d.items.length}. ${go('zinutes', 'Rodyti visus')}</p>` : ''}${d.items.length ? `<div class="list">${d.items.map(c => `<a class="li${c.unread ? ' new' : ''}" href="${H}pokalbis/${c.id}" data-go="pokalbis/${c.id}">${pic(c)}<div><b>${esc(c.otherName)}</b>${c.archived && kind !== 'archyvas' ? ' <span class="tag">Archyve</span>' : ''}<div class="ell mute small">${esc(c.title)}</div><div class="ell last">${c.lastMine ? 'Jūs: ' : ''}${esc(around(c.last, q))}</div></div><span class="small ${c.unread ? 'tag hot' : 'mute'}">${c.unread ? 'Nauja' : when(c.lastAt)}</span></a>`).join('')}</div>` : q ? '' : empty(any ? 'Čia pokalbių nėra.' : 'Pokalbių dar nėra. Parašykite pardavėjui iš skelbimo puslapio.', '', 'telefonai')}`,
        'narrow',
      );
  },
  async pokalbis(id) {
    const d = await api('GET', '/conversations/' + id);
    await refreshMe(); // perskaičius sumažėja neperskaitytų skaičius
    return () => {
      state.view = { id, last: '', chat: true, listingId: d.listing.id };
      page(
        `<div class="talk"><div class="row sp"><h1>${go('pardavejas/' + d.other.id, avatar(d.other) + esc(d.other.name))}</h1>${act('archive', d.archived ? 'Grąžinti iš archyvo' : 'Archyvuoti', 'b alt sm', `data-id="${id}" data-on="${d.archived ? '' : 1}"`)}</div><a id="talk-item" href="${H}skelbimas/${d.listing.id}" data-go="skelbimas/${d.listing.id}"></a></div><div class="chat" id="chat" aria-live="polite"></div><div class="say"><div id="deal" role="group" aria-label="Sandoris"></div><div id="quick" class="chips" role="group" aria-label="Greiti atsakymai" hidden></div><form class="send" data-form="message"><label class="b alt pick" title="Siųsti nuotrauką">${icon('photo')}<span class="sr">Siųsti nuotrauką</span><input type="file" id="chat-file" accept="image/*"></label><textarea name="text" aria-label="Žinutė" placeholder="Rašykite žinutę" required maxlength="2000"></textarea><button class="b">Siųsti</button></form></div>`,
        'narrow',
      );
      const box = document.querySelector('.send textarea');
      box.value = chatDraft(id);
      box.addEventListener('input', () => {
        chatDraft(id, box.value);
        drawQuick();
      });
      drawChat(d);
      if (!DEMO)
        state.timer = setInterval(() => {
          if (!document.hidden && !state.live) reloadChat().catch(() => {});
        }, 5000);
    };
  },
};
