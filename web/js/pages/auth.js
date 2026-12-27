// Prisijungimas, registracija ir slaptažodžio atkūrimas.
import { profileFields } from '../components/profile-form.js';
import { area, field, go, page } from '../ui.js';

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
        `<h1>Prisijunkite</h1><form class="stack" data-form="login">${field('El. paštas', 'email', '', 'type="email" autocomplete="email" required')}${field('Slaptažodis', 'password', '', 'type="password" autocomplete="current-password" required')}<label id="codebox" hidden>Kodas <small>Iš programėlės arba atsarginis kodas</small><input name="code" id="f-code" autocomplete="one-time-code" maxlength="12"></label><p class="err" role="alert"></p><button class="b">Prisijungti</button></form><p>${go('pamirsau', 'Pamiršau slaptažodį')}</p><p>Neturite paskyros? ${go('registracija', 'Užsiregistruokite')}</p>`,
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
        `<h1>Naujas slaptažodis</h1><form class="stack" data-form="reset">${field('Naujas slaptažodis <small>Bent 10 simbolių</small>', 'password', '', 'type="password" autocomplete="new-password" minlength="10" required')}<p class="err" role="alert"></p><button class="b">Išsaugoti slaptažodį</button></form>`,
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
        `<h1>Sukurkite paskyrą</h1><form class="stack" data-form="register">${field('El. paštas', 'email', '', 'type="email" autocomplete="email" required maxlength="200"')}${field('Slaptažodis <small>Bent 10 simbolių</small>', 'password', '', 'type="password" autocomplete="new-password" minlength="10" required')}${profileFields({ sellerType: 'private' })}<label class="ck"><input type="checkbox" name="agree" required><span>Sutinku su ${go('taisykles', 'taisyklėmis')}</span></label><p class="err" role="alert"></p><button class="b">Sukurti paskyrą</button></form>`,
        'narrow',
      );
  },
};
