// Taisyklės ir puslapis bandytojams.
import { day, esc } from '../format.js';
import { how, howSafe } from '../how.js';
import { SUPPORT_TOPICS, TERMS_VERSION } from '../shared.js';
import { termsHtml } from '../terms.js';
import { DEMO, state } from '../state.js';
import { act, go, page } from '../ui.js';

export const TASKS = [
  ['Raskite prekę', 'Raskite baldą Klaipėdoje, pigesnį nei 200 €.'],
  ['Paklauskite pardavėjo', 'Parašykite jam žinutę su klausimu apie prekę.'],
  ['Pasiūlykite kainą', 'Pasiūlykite mažesnę kainą už bet kurią prekę.'],
  ['Nusipirkite', 'Įdėkite dvi prekes į krepšelį ir išsiųskite užklausas.'],
  ['Įdėkite skelbimą', 'Parduokite ką nors iš savo namų, pridėkite nuotrauką.'],
  ['Pakeiskite nuomonę', 'Suraskite, kaip atšaukti užklausą arba grąžinti prekę.'],
];

export default {
  async kontaktai() {
    const c = state.feat?.company;
    return () =>
      page(
        `<h1>Kontaktai ir pagalba</h1>${
          c
            ? `<dl><dt>${c.code ? 'Įmonė' : 'Svetainę valdo'}</dt><dd>${esc(c.name)}</dd>${c.code ? `<dt>Įmonės kodas</dt><dd>${esc(c.code)}</dd>` : ''}${c.vat ? `<dt>PVM kodas</dt><dd>${esc(c.vat)}</dd>` : ''}${c.address ? `<dt>Adresas</dt><dd>${esc(c.address)}</dd>` : ''}${c.email ? `<dt>El. paštas</dt><dd><a href="mailto:${esc(c.email)}">${esc(c.email)}</a></dd>` : ''}</dl>`
            : '<p class="small mute">Svetainė dar bandoma. Įmonės duomenys čia atsiras prieš viešą paleidimą.</p>'
        }
        <h2>Dažni klausimai</h2><details><summary>Prekė neatvyko arba neatitinka aprašymo</summary><p>Atidarykite užsakymą ir spauskite „Turiu problemą“. ${state.feat?.fee ? 'Pinigai sustabdomi, kol klausimas išsprendžiamas.' : 'Dėl pinigų grąžinimo tariatės su pardavėju, o nesutarus padės administratorius.'}</p><p>${go('uzsakymai', 'Atidaryti užsakymus')}</p></details><details><summary>Kada gausiu pinigus už parduotą prekę?</summary><p>${state.feat?.fee ? 'Kai pirkėjas patvirtina, kad viskas gerai, arba praėjus 2 dienoms nuo pristatymo. Perkant iš verslininko – po 14 dienų.' : 'Pirkėjas atsiskaito su jumis tiesiogiai, kaip susitarsite. Platformoje pinigai nelaikomi.'}</p></details><details><summary>Pamiršau slaptažodį</summary><p>${go('pamirsau', 'Atkurti slaptažodį')}</p></details><details><summary>Noriu pranešti apie skelbimą ar žmogų</summary><p>Skelbimo arba pardavėjo puslapyje spauskite „Pranešti“. Taip išnagrinėsime greičiau.</p></details><details><summary>Noriu ištrinti savo duomenis</summary><p>Paskyrą uždarysite ir duomenis atsisiųsite puslapyje „Mano duomenys“.</p></details>
        <h2>Parašykite mums</h2><form class="stack" data-form="support"><label>Tema<select name="topic" required><option value="">Pasirinkite</option>${SUPPORT_TOPICS.map(t => `<option>${t}</option>`).join('')}</select></label>${state.me ? `<p class="small">Atsakysime adresu <b>${esc(state.me.email)}</b>.</p>` : '<label>Jūsų el. paštas<input name="email" type="email" autocomplete="email" required maxlength="200"></label>'}<label>Kuo galime padėti?<textarea name="body" required minlength="10" maxlength="3000"></textarea></label><p class="small mute">Nerašykite slaptažodžių ir banko kortelės duomenų.</p><p class="err" role="alert"></p><div><button class="b">Siųsti</button></div></form>`,
        'narrow',
      );
  },
  async 'kaip-veikia'() {
    return () =>
      page(
        `<h1>Kaip tai veikia</h1>${state.feat?.payments?.test ? '<p class="small mute">Dabar mokėjimai bandomieji, tikri pinigai nejuda.</p>' : ''}${how(
          state.feat,
        )
          .map(p => `<h2>${p.title}</h2><ol class="tasks">${p.steps.map(([t, d]) => `<li><b>${t}</b><p>${d}</p></li>`).join('')}</ol>`)
          .join(
            '',
          )}<p class="buy">${howSafe(state.feat)}</p><div class="row acts">${state.me ? '' : go('registracija', 'Sukurti paskyrą', 'b')}${go('paieska', 'Žiūrėti skelbimus', state.me ? 'b' : 'b alt')}</div><p>${go('taisykles', 'Visos taisyklės')}</p>`,
        'narrow',
      );
  },
  async bandymas() {
    return () =>
      page(
        `<h1>Padėkite patobulinti SKELBORĄ</h1><p>Atlikite kelias užduotis ir parašykite, kur užstrigote. Trunka apie 10 minučių. Bandoma svetainė, o ne jūs, todėl klysti galima.</p>
      ${DEMO ? '<p>Naudotoją keičiate viršuje, oranžinėje juostoje.</p>' : ''}<ol class="tasks">${TASKS.map(t => `<li><b>${t[0]}</b><p>${t[1]}</p></li>`).join('')}</ol>
      <h2>Jūsų pastaba</h2><form class="stack" data-form="feedback"><label>Užduotis<select name="task" id="f-task"><option value="">Bendra pastaba</option>${TASKS.map(t => `<option>${t[0]}</option>`).join('')}</select></label><label>Kas buvo neaišku ar nepatogu?<textarea name="body" id="f-body" required minlength="3" maxlength="3000" placeholder="Pvz., ieškojau mygtuko, bet jo neradau"></textarea></label><p class="err" role="alert"></p><div><button class="b">${DEMO ? 'Kopijuoti pastabą' : 'Siųsti pastabą'}</button></div>${DEMO ? '<p class="small mute">Demonstracija pastabų nesiunčia. Nukopijavę įklijuokite ją žinutėje tam, kas atsiuntė šią nuorodą.</p>' : ''}</form>`,
        'narrow',
      );
  },
  async taisykles() {
    return () =>
      page(
        `<h1>Taisyklės ir privatumas</h1><p class="tag hot" style="white-space:normal">Darbinis projektas. Prieš viešą paleidimą tekstą turi parengti arba patikrinti teisininkas.</p>
      <p class="small mute">Galioja nuo ${day(TERMS_VERSION)}</p>${state.me?.needTerms ? `<div class="buy row sp"><span>Perskaitę patvirtinkite, kad sutinkate. Mygtukas yra ir puslapio apačioje.</span>${act('terms', 'Sutinku su taisyklėmis')}</div>` : ''}
      <nav class="row acts" aria-label="Turinys">${act('jump', 'Naudojimosi taisyklės', 'b alt', 'data-to="naudojimas"')}${act('jump', 'Privatumo politika', 'b alt', 'data-to="privatumas"')}</nav>
      ${termsHtml(state.feat)}${state.me?.needTerms ? `<div>${act('terms', 'Sutinku su taisyklėmis')}</div>` : ''}`,
        'narrow',
      );
  },
};
