// Paskyra, dviejų žingsnių prisijungimas, blokavimas, išsaugotos paieškos.
import { install, pushOff, pushOn } from '../components/device.js';
import { dropDraft } from '../components/draft.js';
import { api } from '../api.js';
import { esc } from '../format.js';
import { nav, needLogin, render } from '../router.js';
import { TERMS_VERSION } from '../shared.js';
import { state } from '../state.js';
import { ask, field, toast } from '../ui.js';

export default {
  /** Peršoka į puslapio vietą. Adresas nekeičiamas, nes demonstracijoje jame telpa pats puslapis. */
  jump(b) {
    const t = document.getElementById(b.dataset.to);
    t.tabIndex = -1;
    t.focus({ preventScroll: true });
    t.scrollIntoView({ block: 'start' });
  },
  async 'save-search'(b) {
    if (needLogin()) return;
    await api('POST', '/searches', { query: state.view.sp.toString() });
    b.remove();
    toast('Išsaugota. Pranešime, kai atsiras naujų skelbimų.');
  },
  async 'del-search'(b) {
    await api('DELETE', '/searches/' + b.dataset.id);
    render(true);
  },
  async block(b) {
    if (needLogin()) return;
    const on = !!b.dataset.on,
      run = async () => {
        await api(on ? 'PUT' : 'DELETE', '/blocks/' + b.dataset.id);
        toast(on ? 'Naudotojas užblokuotas.' : 'Naudotojas atblokuotas.');
        render(true);
      };
    return on
      ? ask(
          'Blokuoti naudotoją?',
          '<p>Vienas kitam negalėsite rašyti ir siųsti naujų užklausų. Jau pradėtą užsakymą užbaigti bus galima.</p>',
          'Blokuoti',
          run,
        )
      : run();
  },
  email() {
    ask(
      'Pakeisti el. paštą',
      `${field('Naujas el. paštas', 'email', '', 'type="email" required maxlength="200"')}${field('Slaptažodis', 'password', '', 'type="password" autocomplete="current-password" required')}`,
      'Siųsti patvirtinimą',
      async f => {
        await api('POST', '/me/email', f);
        toast('Patvirtinimo nuorodą išsiuntėme nauju adresu.');
      },
    );
  },
  '2fa-on'() {
    ask(
      'Įjungti dviejų žingsnių prisijungimą',
      field('Slaptažodis', 'password', '', 'type="password" autocomplete="current-password" required'),
      'Tęsti',
      async f => {
        const s = await api('POST', '/me/2fa/setup', f);
        setTimeout(() =>
          ask(
            'Susiekite programėlę',
            `<p>Nuskaitykite kodą kitu įrenginiu arba ${`<a href="${esc(s.uri)}">atidarykite programėlę šiame telefone</a>`}.</p><img src="${esc(s.qr)}" alt="QR kodas" width="220" height="220"><p class="small">Arba įveskite raktą ranka:<br><b style="overflow-wrap:anywhere">${esc(s.secret.match(/.{4}/g).join(' '))}</b></p>${field('6 skaitmenų kodas iš programėlės', 'code', '', 'inputmode="numeric" autocomplete="one-time-code" required maxlength="7"')}`,
            'Įjungti',
            async g => {
              const { codes } = await api('POST', '/me/2fa/enable', g);
              setTimeout(() =>
                ask(
                  'Išsisaugokite atsarginius kodus',
                  `<p>Jei prarasite telefoną, prisijungsite vienu iš šių kodų. Kiekvienas tinka kartą, vėliau jų neberodysime.</p><pre class="codes">${codes.join('\n')}</pre>`,
                  'Išsisaugojau',
                  async () => render(true),
                ),
              );
            },
          ),
        );
      },
    );
  },
  '2fa-off'() {
    ask(
      'Išjungti dviejų žingsnių prisijungimą?',
      `${field('Slaptažodis', 'password', '', 'type="password" autocomplete="current-password" required')}${field('Kodas iš programėlės arba atsarginis kodas', 'code', '', 'required maxlength="12" autocomplete="one-time-code"')}`,
      'Išjungti',
      async f => {
        await api('POST', '/me/2fa/disable', f);
        toast('Išjungta.');
        render(true);
      },
    );
  },
  async install() {
    if (await install()) toast('SKELBORA įdiegta.');
    render(true);
  },
  async 'push-on'() {
    await pushOn();
    toast('Pranešimai įjungti.');
    render(true);
  },
  async 'push-off'() {
    await pushOff();
    toast('Pranešimai išjungti.');
    render(true);
  },
  async logout() {
    await api('POST', '/auth/logout', {});
    dropDraft();
    nav('');
  },
  'see-pass'(b) {
    const i = b.previousElementSibling,
      on = i.type === 'password';
    i.type = on ? 'text' : 'password';
    b.textContent = on ? 'Slėpti' : 'Rodyti';
    b.setAttribute('aria-pressed', on);
  },
  async terms() {
    await api('POST', '/me/terms', { version: TERMS_VERSION });
    toast('Ačiū, sutikimas įrašytas.');
    render();
  },
  async resend() {
    await api('POST', '/auth/verify/resend', {});
    toast('Laišką išsiuntėme. Patikrinkite ir šlamšto aplanką.');
  },
  close() {
    ask(
      'Uždaryti paskyrą?',
      `<p>Skelbimai bus pašalinti, asmens duomenys ištrinti. Atkurti nebus galima.</p><label>Slaptažodis<input type="password" name="password" required autocomplete="current-password"></label>`,
      'Uždaryti visam laikui',
      async f => {
        await api('DELETE', '/me', f);
        toast('Paskyra uždaryta.');
        nav('');
      },
    );
  },
};
