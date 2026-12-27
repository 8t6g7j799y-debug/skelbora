// Paskyra, sauga, pranešimai, įsiminti skelbimai ir paieškos.
import { api } from '../api.js';
import { profileFields } from '../components/profile-form.js';
import { esc, when } from '../format.js';
import { DEMO, H, state } from '../state.js';
import { act, card, empty, field, go, page } from '../ui.js';

export default {
  async megstami() {
    const d = await api('GET', '/listings?fav=1');
    return () =>
      page(
        `<h1>Įsiminti skelbimai</h1>${d.items.length ? `<div class="grid">${d.items.map(card).join('')}</div>` : empty('Paspauskite širdelę prie skelbimo, ir jis atsiras čia.', go('paieska', 'Naršyti skelbimus', 'b'), 'transportas')}`,
      );
  },
  async pranesimai() {
    const d = await api('GET', '/notifications');
    if (state.unread.notifications) {
      await api('POST', '/notifications/read', {});
      state.unread.notifications = 0;
    }
    return () =>
      page(
        `<h1>Pranešimai</h1>${d.items.length ? `<div class="list">${d.items.map(n => `<${n.link ? `a href="${H}${esc(n.link)}" data-go="${esc(n.link)}"` : 'div'} class="li plain"><span>${n.read ? esc(n.body) : `<b>${esc(n.body)}</b>`}</span><span class="mute small">${when(n.createdAt)}</span></${n.link ? 'a' : 'div'}>`).join('')}</div>` : empty('Pranešimų nėra.', '', 'sodas')}`,
        'narrow',
      );
  },
  async paskyra() {
    return () =>
      page(
        `<div class="row sp"><h1>${esc(state.me.name)}</h1>${DEMO ? '' : act('logout', 'Atsijungti', 'b alt')}</div><nav class="list" aria-label="Paskyros skyriai">${[['mano', 'Mano skelbimai'], ['balansas', 'Mano pinigai'], ['statistika', 'Pardavėjo statistika'], ['uzsakymai', 'Perku'], ['uzsakymai?side=seller', 'Parduodu'], ['pasiulymai', 'Kainos pasiūlymai'], ['mano-parduotuve', 'Mano parduotuvė'], ['megstami', 'Įsiminti skelbimai'], ['paieskos', 'Išsaugotos paieškos'], ['pranesimai', 'Pranešimai'], ['pardavejas/' + state.me.id, 'Mano viešas profilis'], ['sauga', DEMO ? 'Užblokuoti naudotojai' : 'Prisijungimas ir sauga'], ...(state.me.role === 'admin' ? [['admin', 'Administravimas']] : [])].map(([p, t]) => go(p, `<b>${t}</b>`, 'li plain')).join('')}</nav>
      <h2>Mano duomenys</h2><form class="stack" data-form="profile">${profileFields(state.me)}<label class="ck"><input type="checkbox" name="emailNotify"${state.me.emailNotify ? ' checked' : ''}><span>Siųsti man laiškus apie užsakymus ir žinutes</span></label><p class="err" role="alert"></p><div><button class="b">Išsaugoti</button></div></form>
      ${DEMO ? '' : `<h2>Privatumas</h2><div class="row"><a class="b alt" href="/api/me/export" download>Atsisiųsti mano duomenis</a>${act('close', 'Uždaryti paskyrą', 'b red')}</div>`}`,
        'narrow',
      );
  },
  async sauga() {
    const b = await api('GET', '/blocks');
    return () =>
      page(
        `<h1>${DEMO ? 'Užblokuoti naudotojai' : 'Prisijungimas ir sauga'}</h1>${
          DEMO
            ? ''
            : `<h2>Dviejų žingsnių prisijungimas</h2>${state.me.twoFactor ? `<p><span class="tag ok">Įjungta</span> Prisijungiant prašoma kodo iš programėlės.</p><div>${act('2fa-off', 'Išjungti', 'b red')}</div>` : `<p>Net sužinojęs slaptažodį, kitas žmogus be jūsų telefono neprisijungs. Reikės autentifikavimo programėlės.</p><div>${act('2fa-on', 'Įjungti')}</div>`}
      <h2>El. paštas</h2><p>${esc(state.me.email)}</p><div>${act('email', 'Pakeisti el. paštą', 'b alt')}</div>
      <h2>Slaptažodis</h2><form class="stack" data-form="password">${field('Dabartinis slaptažodis', 'current', '', 'type="password" autocomplete="current-password" required')}${field('Naujas slaptažodis <small>Bent 10 simbolių</small>', 'password', '', 'type="password" autocomplete="new-password" minlength="10" required')}<p class="err" role="alert"></p><div><button class="b alt">Pakeisti slaptažodį</button></div></form><h2>Užblokuoti naudotojai</h2>`
        }<div class="list">${b.items.map(u => `<div class="li plain"><b>${esc(u.name)}</b>${act('block', 'Atblokuoti', 'b alt', `data-id="${u.id}" data-on=""`)}</div>`).join('') || '<p class="mute">Nieko neužblokavote. Blokuoti galima naudotojo profilyje.</p>'}</div>`,
        'narrow',
      );
  },
  async paieskos() {
    const d = await api('GET', '/searches');
    return () =>
      page(
        `<h1>Išsaugotos paieškos</h1>${d.items.length ? `<p>Pranešime, kai atsiras naujų skelbimų.</p><div class="list">${d.items.map(x => `<div class="li plain">${go('paieska?' + x.query, `<b>${esc(x.label)}</b>`)}${act('del-search', 'Ištrinti', 'b alt', `data-id="${x.id}"`)}</div>`).join('')}</div>` : empty('Pasirinkite filtrus paieškoje ir paspauskite „Pranešti apie naujus“.', go('paieska', 'Atidaryti paiešką', 'b'), 'telefonai')}`,
        'narrow',
      );
  },
};
