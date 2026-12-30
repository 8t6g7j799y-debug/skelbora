// Taisyklės ir puslapis bandytojams.
import { day, esc, eur } from '../format.js';
import { how, howSafe } from '../how.js';
import { SUPPORT_TOPICS, TERMS_VERSION } from '../shared.js';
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
            ? `<dl><dt>Įmonė</dt><dd>${esc(c.name)}</dd>${c.code ? `<dt>Įmonės kodas</dt><dd>${esc(c.code)}</dd>` : ''}${c.vat ? `<dt>PVM kodas</dt><dd>${esc(c.vat)}</dd>` : ''}${c.address ? `<dt>Adresas</dt><dd>${esc(c.address)}</dd>` : ''}${c.email ? `<dt>El. paštas</dt><dd><a href="mailto:${esc(c.email)}">${esc(c.email)}</a></dd>` : ''}</dl>`
            : '<p class="small mute">Svetainė dar bandoma. Įmonės duomenys čia atsiras prieš viešą paleidimą.</p>'
        }
        <h2>Dažni klausimai</h2><details><summary>Prekė neatvyko arba neatitinka aprašymo</summary><p>Atidarykite užsakymą ir spauskite „Turiu problemą“. Pinigai sustabdomi, kol klausimas išsprendžiamas.</p><p>${go('uzsakymai', 'Atidaryti užsakymus')}</p></details><details><summary>Kada gausiu pinigus už parduotą prekę?</summary><p>Kai pirkėjas patvirtina, kad viskas gerai, arba praėjus 2 dienoms nuo pristatymo. Perkant iš verslininko – po 14 dienų.</p></details><details><summary>Pamiršau slaptažodį</summary><p>${go('pamirsau', 'Atkurti slaptažodį')}</p></details><details><summary>Noriu pranešti apie skelbimą ar žmogų</summary><p>Skelbimo arba pardavėjo puslapyje spauskite „Pranešti“. Taip išnagrinėsime greičiau.</p></details><details><summary>Noriu ištrinti savo duomenis</summary><p>Paskyrą uždarysite ir duomenis atsisiųsite puslapyje „Mano duomenys“.</p></details>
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
      <h2>Kas gali naudotis</h2><p>Pirkti ir parduoti gali tik pilnamečiai, sulaukę 18 metų.</p>
      <h2>Ko negalima skelbti</h2><p>Gyvūnų be privalomų duomenų, ginklų ir šaudmenų, narkotinių medžiagų, receptinių vaistų, tabako ir alkoholio, vogtų ar suklastotų prekių, asmens dokumentų, svetimų asmens duomenų ir kitų prekių, kuriomis prekiauti draudžia įstatymai.</p>
      <h2>Kaip vyksta pirkimas</h2><p>Siunčiama prekė nuperkama paspaudus „Pirkti dabar“ ir apmokama per 60 minučių. Atsiimant vietoje pirkėjas siunčia užklausą, pardavėjas ją priima, o atsiskaitote susitikę. Kol prijungtas tik bandomasis režimas, tikri pinigai nejuda.</p>
      ${
        state.feat?.fee
          ? `<h2>Kiek kainuoja</h2><p>Pardavėjai nemoka nieko ir gauna visą prekės kainą. Pirkėjas prie siunčiamos prekės kainos moka siuntimą ir pirkėjo apsaugą: ${String(state.feat.fee.percent).replace('.', ',')} % prekių kainos ir ${eur(state.feat.fee.cents).replace('Atiduodu', '0 €')}. Bendra suma rodoma prieš perkant.</p>
      <h2>Pirkėjo apsauga</h2><p>Pinigai laikomi, kol gaunate prekę. Pardavėjas turi išsiųsti per 5 darbo dienas, kitaip pinigai grąžinami. Gavę siuntą, per 2 dienas paspauskite „Viskas gerai“ arba „Turiu problemą“. Nieko nepranešus pinigai pervedami pardavėjui. Perkant iš verslininko šis laikas yra 14 dienų. Jei prekė neatitinka aprašymo, pardavėjas prašo ją grąžinti, pasiūlo grąžinti dalį pinigų arba grąžina visus be prekės. Su dalimi turite sutikti patys. Grąžinimo siuntą apmoka pirkėjas: jei ją sukuria svetainėje, siuntimo kaina atimama iš grąžinamos sumos. Gavęs prekę atgal, pardavėjas turi 2 dienas ją patikrinti. Nesutarus sprendžia administracija.</p>
      <h2>Jei siunta dingo arba sugadinta</h2><p>Apie negautą siuntą galima pranešti praėjus 7 dienoms nuo išsiuntimo, apie sugadintą – kai tik ją gaunate. Tokius atvejus sprendžia administracija, nes pardavėjas dėl kurjerio klaidos dažniausiai nekaltas. Neatsiimtai siuntai grįžus pardavėjui, pinigai grąžinami pirkėjui.</p>`
          : ''
      }
      <h2>Kaip nagrinėjami pranešimai</h2><p>Kiekvieną pranešimą peržiūri administratorius. Sprendimas turi turėti motyvą, jį gauna skelbimo autorius ir pranešėjas. Sistema taip pat automatiškai pažymi skelbimus, kuriuos verta patikrinti (pvz., neįprastai maža kaina arba svetima nuotrauka), bet sprendžia visada žmogus. Dėl pašalinto skelbimo ar apribotos paskyros galima pateikti apeliaciją.</p>
      <h2>Kokie duomenys saugomi</h2><p>El. paštas (kitiems nerodomas), vardas, miestas, telefonas (jei nurodote), skelbimai, žinutės, užsakymai ir pagalbos klausimai. Siunčiamos prekės pirkėjo ir pardavėjo telefonai perduodami tik kurjeriui. Pristatymo adresą pardavėjas mato tik priėmęs užsakymą. Kilus ginčui, kol jis atviras, administratorius mato to užsakymo šalių susirašinėjimą, ir kiekviena tokia peržiūra įrašoma. Naudojamas vienas būtinas prisijungimo slapukas, sekimo slapukų nėra. Neseniai žiūrėtų skelbimų sąrašas ir nebaigto skelbimo tekstas laikomi tik jūsų įrenginyje. Laiškus apie užsakymus ir žinutes galite išjungti. Įjungus pranešimus telefone, juos pristato naršyklės gamintojo tarnyba (pvz., „Google“ arba „Apple“): pranešimas užšifruotas, jo turinio ji nemato. Savo duomenis galite atsisiųsti, o paskyrą uždaryti paskyros puslapyje.</p>
      <h2>Kiek laiko duomenys saugomi</h2><ul class="dots"><li>Pokalbiai: 2 metus nuo paskutinės žinutės.</li><li>Pristatymo adresas ir telefonas užsakyme: metus po užsakymo pabaigos.</li><li>Parduotų ir pašalintų prekių nuotraukos: metus.</li><li>Pranešimai svetainėje: pusę metų.</li><li>Atsakyti pagalbos klausimai: 2 metus.</li><li>Sąskaitos faktūros: tiek, kiek reikalauja apskaitos įstatymai.</li><li>Nepatvirtinta paskyra ištrinama po 30 dienų.</li><li>Užsakymų ir mokėjimų įrašai: tiek, kiek reikalauja mokesčių ir apskaitos įstatymai.</li></ul>
      <h2>Mokesčių inspekcijai perduodami duomenys</h2><p>Jei per metus parduodate bent 30 prekių arba už daugiau nei 2000 €, Europos Sąjungos taisyklės (DAC7) įpareigoja mus surinkti jūsų vardą, pavardę, gimimo datą, adresą bei mokesčių mokėtojo kodą ir kartą per metus pranešti apie jūsų pardavimus. Duomenis saugome užšifruotus. Jų nepateikus po dviejų priminimų ir 60 dienų, pinigų pervedimai sustabdomi, kol duomenis pateiksite. Pasiekus ribą, šie duomenys saugomi ir uždarius paskyrą.</p>${state.me?.needTerms ? `<div>${act('terms', 'Sutinku su taisyklėmis')}</div>` : ''}`,
        'narrow',
      );
  },
};
