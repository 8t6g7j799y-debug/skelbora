// Žinutės.
import { api, refreshMe } from '../api.js';
import { icon } from '../art.js';
import { esc, eur, when } from '../format.js';
import { riskOf } from '../shared.js';
import { DEMO, H, state } from '../state.js';
import { empty, go, page, pic } from '../ui.js';

export function drawChat(ms) {
  const warn = m => {
    const w = m.mine || m.image ? '' : riskOf(m.body, location.host);
    return w && `<p class="warn">${icon('bell')}<span><b>Būkite atsargūs.</b> ${w}</span></p>`;
  };
  const key = ms.at(-1)?.id;
  if (key === state.view.last) return;
  state.view.last = key;
  document.getElementById('chat').innerHTML = ms
    .map(
      m =>
        `<div class="msg ${m.mine ? 'me' : ''}">${m.image ? `<img src="${m.url ? esc(m.url) : `/api/messages/${m.id}/image`}" alt="Nuotrauka pokalbyje">` : esc(m.body)}<time>${when(m.createdAt)}</time></div>${warn(m)}`,
    )
    .join('');
  const end = () => scrollTo(0, document.body.scrollHeight);
  end();
  document.querySelectorAll('#chat img').forEach(i => {
    i.onload = end;
  });
}

export default {
  async zinutes() {
    const d = await api('GET', '/conversations');
    return () =>
      page(
        `<h1>Žinutės</h1>${d.items.length ? `<div class="list">${d.items.map(c => `<a class="li" href="${H}pokalbis/${c.id}" data-go="pokalbis/${c.id}">${pic(c)}<div><b>${esc(c.otherName)}</b><div class="ell mute small">${esc(c.title)}</div><div class="ell">${c.lastMine ? 'Jūs: ' : ''}${esc(c.last)}</div></div><span class="small ${c.unread ? 'tag hot' : 'mute'}">${c.unread ? 'Nauja' : when(c.lastAt)}</span></a>`).join('')}</div>` : empty('Pokalbių dar nėra. Parašykite pardavėjui iš skelbimo puslapio.', '', 'telefonai')}`,
        'narrow',
      );
  },
  async pokalbis(id) {
    const d = await api('GET', '/conversations/' + id);
    await refreshMe(); // perskaičius sumažėja neperskaitytų skaičius
    return () => {
      state.view = { id, last: '' };
      page(
        `<div><h1>${esc(d.other.name)}</h1><p>${go('skelbimas/' + d.listing.id, esc(d.listing.title))}, ${eur(d.listing.priceCents)}</p></div><div class="chat" id="chat" aria-live="polite"></div><form class="send" data-form="message"><label class="b alt pick" title="Siųsti nuotrauką">${icon('photo')}<span class="sr">Siųsti nuotrauką</span><input type="file" id="chat-file" accept="image/*"></label><textarea name="text" aria-label="Žinutė" placeholder="Rašykite žinutę" required maxlength="2000"></textarea><button class="b">Siųsti</button></form>`,
        'narrow',
      );
      drawChat(d.messages);
      if (!DEMO)
        state.timer = setInterval(() => {
          if (!document.hidden && !state.live)
            api('GET', '/conversations/' + id)
              .then(x => state.view.id === id && drawChat(x.messages))
              .catch(() => {});
        }, 5000);
    };
  },
};
