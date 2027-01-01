// Paskyra, sauga, pranešimai, įsiminti skelbimai ir paieškos.
import { icon } from '../art.js';
import { api } from '../api.js';
import { canInstall, installed, isIos, pushState } from '../components/device.js';
import { profileFields } from '../components/profile-form.js';
import { day, esc, when } from '../format.js';
import { DEMO, H, state } from '../state.js';
import { act, card, empty, field, go, moreBtn, page } from '../ui.js';

/** Meniu eilučių ikonos. */
const ICONS = {
  admin: 'shield',
  uzsakymai: 'box',
  pasiulymai: 'tag',
  mano: 'list',
  balansas: 'wallet',
  mokesciai: 'doc',
  statistika: 'chart',
  'mano-parduotuve': 'shop',
  megstami: 'heart',
  paieskos: 'search',
  duomenys: 'doc',
  pardavejas: 'user',
  pranesimai: 'bell',
  programele: 'telefonai',
  sauga: 'lock',
};

export default {
  async megstami() {
    const d = await api('GET', '/listings?fav=1');
    return () =>
      page(
        `<h1>Įsiminti skelbimai</h1>${d.items.length ? `<div class="grid" id="results">${d.items.map(card).join('')}</div>${moreBtn(d, '/listings?fav=1', card)}` : empty('Paspauskite širdelę prie skelbimo, ir jis atsiras čia.', go('paieska', 'Naršyti skelbimus', 'b'), 'transportas')}`,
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
        `<h1>Pranešimai</h1>${DEMO ? '' : `<p>${go('programele', 'Gauti pranešimus telefone')}</p>`}${d.items.length ? `<div class="list">${d.items.map(n => `<${n.link ? `a href="${H}${esc(n.link)}" data-go="${esc(n.link)}"` : 'div'} class="li plain"><span>${n.read ? esc(n.body) : `<b>${esc(n.body)}</b>`}</span><span class="mute small">${when(n.createdAt)}</span></${n.link ? 'a' : 'div'}>`).join('')}</div>` : empty('Pranešimų nėra.', '', 'sodas')}`,
        'narrow',
      );
  },
  async programele() {
    const s = await pushState(),
      ios = isIos();
    return () =>
      page(
        `<h1>Programėlė ir pranešimai</h1><h2>SKELBORA pradžios ekrane</h2>${
          installed()
            ? '<p><span class="tag ok">Įdiegta</span> SKELBORĄ atidarote kaip programėlę.</p>'
            : ios
              ? '<p>„Safari“ apačioje paspauskite dalijimosi mygtuką, tada „Įtraukti į pradžios ekraną“ (angl. „Add to Home Screen“).</p>'
              : `<p>Atidarysite vienu paspaudimu, be naršyklės juostos. Nieko siųstis iš parduotuvės nereikia.</p><div id="install"${canInstall() ? '' : ' hidden'}>${act('install', 'Įdiegti SKELBORĄ')}</div><p class="small mute">Jei mygtuko nėra, naršyklės meniu pasirinkite „Įdiegti programą“ arba „Pridėti prie pradžios ekrano“.</p>`
        }
        <h2>Pranešimai šiame įrenginyje</h2>${
          {
            on: `<p><span class="tag ok">Įjungta</span> Pranešime apie naujas žinutes, užsakymus ir kainas.</p><div>${act('push-off', 'Išjungti', 'b red')}</div>`,
            off: `<p>Sužinosite iš karto, kai parašys pirkėjas arba pasikeis užsakymas. Žinutės teksto užrakintame ekrane nerodome.</p><div>${act('push-on', 'Įjungti pranešimus')}</div>`,
            denied: '<p>Pranešimai šiai svetainei užblokuoti. Leiskite juos naršyklės arba telefono nustatymuose ir grįžkite čia.</p>',
            none:
              ios && !installed()
                ? '<p>„iPhone“ pranešimus rodo tik įdiegtos programėlės. Pirmiausia įtraukite SKELBORĄ į pradžios ekraną ir atidarykite ją iš ten.</p>'
                : '<p>Ši naršyklė pranešimų nepalaiko.</p>',
          }[s]
        }<p class="small mute">Atsijungus pranešimai šiame įrenginyje išsijungia.</p>`,
        'narrow',
      );
  },
  async paskyra() {
    const sec = (title, items) =>
      `<section><h2>${title}</h2><nav class="list" aria-label="${title}">${items
        .filter(Boolean)
        .map(([p, t, n]) =>
          go(p, `${icon(ICONS[p.split('/')[0]] ?? 'box')}<b>${t}</b>${n ? `<span class="dot">${n}</span>` : ''}`, 'li plain'),
        )
        .join('')}</nav></section>`;
    return () =>
      page(
        `<div class="row sp"><h1>${esc(state.me.name)}</h1>${DEMO ? '' : act('logout', 'Atsijungti', 'b alt')}</div>
        
        <div class="menu">${state.me.role === 'admin' ? sec('SKELBORA', [['admin', 'Administravimas', state.unread.admin]]) : ''}${sec(
          'Pirkimas ir pardavimas',
          [
            ['uzsakymai', 'Užsakymai', state.unread.orders],
            ['pasiulymai', 'Kainos pasiūlymai'],
            ['mano', 'Mano skelbimai'],
            (DEMO || state.feat?.payments) && ['balansas', 'Mano pinigai'],
            ['mokesciai', 'Mokesčių duomenys'],
            ['statistika', 'Pardavėjo statistika'],
            ['mano-parduotuve', 'Mano parduotuvė'],
          ],
        )}${sec('Man patinka', [
          ['megstami', 'Įsiminti skelbimai'],
          ['paieskos', 'Išsaugotos paieškos'],
        ])}${sec('Nustatymai', [
          ['duomenys', 'Mano duomenys'],
          ['pardavejas/' + state.me.id, 'Mano viešas profilis'],
          ['pranesimai', 'Pranešimai', state.unread.notifications],
          !DEMO && ['programele', 'Programėlė ir pranešimai telefone'],
          ['sauga', DEMO ? 'Užblokuoti naudotojai' : 'Prisijungimas ir sauga'],
        ])}</div>`,
        'narrow',
      );
  },
  async duomenys() {
    return () =>
      page(
        `<h1>Mano duomenys</h1><form class="stack" data-form="profile">${profileFields(state.me)}<label class="ck"><input type="checkbox" name="emailNotify"${state.me.emailNotify ? ' checked' : ''}><span>Siųsti man laiškus apie užsakymus ir žinutes</span></label><p class="err" role="alert"></p><div><button class="b">Išsaugoti</button></div></form>
      ${DEMO ? '' : `${state.me.termsVersion ? `<p class="small mute">Sutikote su taisyklėmis, galiojančiomis nuo ${day(state.me.termsVersion)}</p>` : ''}<h2>Privatumas</h2><div class="row"><a class="b alt" href="/api/me/export" download>Atsisiųsti mano duomenis</a>${act('close', 'Uždaryti paskyrą', 'b red')}</div>`}`,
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
