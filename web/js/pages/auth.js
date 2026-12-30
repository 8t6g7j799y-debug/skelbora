// Prisijungimas, registracija ir slaptažodžio atkūrimas.
import { businessFields } from '../components/profile-form.js';
import { H, state } from '../state.js';
import { area, field, go, page, passField } from '../ui.js';

/** Kodėl prašoma prisijungti: rodoma, kai žmogus atėjo paspaudęs konkretų mygtuką. */
const WHY = {
  ikelti: 'Kad įdėtumėte skelbimą, reikia paskyros.',
  skelbimas: 'Kad tęstumėte, reikia paskyros. Po to grįšite į tą patį skelbimą.',
  uzsakymai: 'Užsakymus matysite prisijungę.',
  zinutes: 'Žinutes matysite prisijungę.',
  krepselis: 'Krepšelį matysite prisijungę.',
};
const why = () => {
  const t = WHY[state.afterLogin.split(/[/?]/)[0]];
  return t ? `<p>${t}</p>` : '';
};

export default {
  async apeliacija() {
    return () =>
      page(
        `<h1>Apeliacija dėl apribotos paskyros</h1><p>Paaiškinkite, kodėl nesutinkate su sprendimu. Atsakymą gausite el. paštu.</p><form class="stack" data-form="appeal">${field('El. paštas', 'email', '', 'type="email" autocomplete="email" required')}${field('Slaptažodis', 'password', '', 'type="password" autocomplete="current-password" required')}${area('Paaiškinimas', 'text', 10, 2000)}<p class="err" role="alert"></p><button class="b">Pateikti apeliaciją</button></form>`,
        'narrow',
      );
  },
  async 'pakeisti-pasta'() {
    return () =>
      page(
        `<h1>Patvirtinkite naują el. paštą</h1><form class="stack" data-form="newmail"><p class="err" role="alert"></p><button class="b">Patvirtinti</button></form>`,
        'narrow',
      );
  },
  async prisijungti() {
    return () =>
      page(
        `<h1>Prisijunkite</h1>${why()}<form class="stack" data-form="login">${field('El. paštas', 'email', '', 'type="email" autocomplete="email" required')}${passField('Slaptažodis', 'autocomplete="current-password"')}<label id="codebox" hidden>Kodas <small>Iš programėlės arba atsarginis kodas</small><input name="code" id="f-code" autocomplete="one-time-code" maxlength="12"></label><p class="err" role="alert"></p><button class="b">Prisijungti</button></form><p>${go('pamirsau', 'Pamiršau slaptažodį')}</p><div class="buy stack"><p><b>Dar neturite paskyros?</b> Tai nemokama ir trunka minutę.</p>${go('registracija', 'Sukurti paskyrą', 'b alt')}</div>`,
        'narrow',
      );
  },
  async pamirsau() {
    return () =>
      page(
        `<h1>Atkurkite slaptažodį</h1><p>Įveskite paskyros el. paštą. Atsiųsime nuorodą naujam slaptažodžiui.</p><form class="stack" data-form="forgot">${field('El. paštas', 'email', '', 'type="email" autocomplete="email" required')}<p class="err" role="alert"></p><button class="b">Siųsti nuorodą</button></form>`,
        'narrow',
      );
  },
  async atkurti() {
    return () =>
      page(
        `<h1>Naujas slaptažodis</h1><form class="stack" data-form="reset">${passField('Naujas slaptažodis <small>Bent 10 simbolių</small>', 'autocomplete="new-password" minlength="10"')}<p class="err" role="alert"></p><button class="b">Išsaugoti slaptažodį</button></form>`,
        'narrow',
      );
  },
  async patvirtinti() {
    return () =>
      page(
        `<h1>Patvirtinkite el. paštą</h1><p>Liko vienas paspaudimas.</p><form class="stack" data-form="verify"><p class="err" role="alert"></p><button class="b">Patvirtinti el. paštą</button></form>`,
        'narrow',
      );
  },
  async registracija() {
    return () =>
      page(
        `<h1>Sukurkite paskyrą</h1>${why()}<form class="stack" data-form="register">${field('Vardas <small>Matomas visiems</small>', 'name', '', 'required minlength="2" maxlength="60" autocomplete="nickname"')}${field('El. paštas <small>Kitiems nerodomas</small>', 'email', '', 'type="email" autocomplete="email" required maxlength="200"')}${passField('Slaptažodis <small>Bent 10 simbolių</small>', 'autocomplete="new-password" minlength="10"')}<details><summary>Parduosite kaip įmonė, ūkininkas ar verslininkas?</summary><div class="stack">${businessFields({ sellerType: 'private' })}</div></details><label class="ck"><input type="checkbox" name="adult" required><span>Man yra 18 metų arba daugiau</span></label><label class="ck"><input type="checkbox" name="agree" required><span>Sutinku su <a href="${H}taisykles" target="_blank">taisyklėmis</a></span></label><p class="err" role="alert"></p><button class="b">Sukurti paskyrą</button></form><p>Jau turite paskyrą? ${go('prisijungti', 'Prisijunkite')}</p>`,
        'narrow',
      );
  },
};
