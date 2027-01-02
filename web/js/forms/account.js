// Prisijungimas, registracija ir profilis.
import { api, refreshMe } from '../api.js';
import { nav, render } from '../router.js';
import { state } from '../state.js';
import { go, toast } from '../ui.js';

export const entered = async () => {
  const p = state.afterLogin;
  state.afterLogin = '';
  nav(p || state.last, true);
};

export default {
  async login(f, el) {
    try {
      await api('POST', '/auth/login', f);
    } catch (e) {
      if (e.needCode) {
        const b = document.getElementById('codebox'),
          first = b.hidden;
        b.hidden = false;
        el.code.required = true;
        el.code.value = '';
        el.code.focus();
        if (first) return;
      }
      if (e.suspended && !el.querySelector('[data-go=apeliacija]'))
        el.querySelector('.err').insertAdjacentHTML('afterend', `<p>${go('apeliacija', 'Pateikti apeliaciją')}</p>`);
      throw e;
    }
    await entered();
  },
  async appeal(f, el) {
    await api('POST', '/appeals/account', f);
    el.outerHTML = '<p role="status"><b>Apeliacija pateikta.</b> Atsakymą gausite el. paštu.</p>';
  },
  async newmail() {
    await api('POST', '/auth/email', { token: location.hash.slice(1) });
    toast('El. paštas pakeistas.');
    nav(state.me ? 'sauga' : 'prisijungti', true);
  },
  async register(f, el) {
    try {
      await api('POST', '/auth/register', { ...f, agree: f.agree === 'on', adult: f.adult === 'on' });
    } catch (e) {
      if (e.status === 409 && !el.querySelector('[data-go=pamirsau]'))
        el.querySelector('.err').insertAdjacentHTML(
          'afterend',
          `<p>${go('prisijungti', 'Prisijungti')} arba ${go('pamirsau', 'atkurti slaptažodį')}</p>`,
        );
      throw e;
    }
    toast('Paskyra sukurta. Patvirtinimo nuorodą išsiuntėme el. paštu.');
    await entered();
  },
  async forgot(f, el) {
    await api('POST', '/auth/forgot', f);
    el.outerHTML =
      '<p role="status"><b>Jei toks el. paštas registruotas, laišką netrukus gausite.</b> Patikrinkite ir šlamšto aplanką. Nuoroda galioja 1 valandą.</p>';
  },
  async reset(f) {
    await api('POST', '/auth/reset', { ...f, token: location.hash.slice(1) });
    toast('Slaptažodis pakeistas. Prisijunkite.');
    nav('prisijungti', true);
  },
  async verify() {
    await api('POST', '/auth/verify', { token: location.hash.slice(1) });
    toast('El. paštas patvirtintas.');
    await refreshMe();
    nav((await api('GET', '/drafts').catch(() => ({ items: [] }))).items.length ? 'ikelti' : '', true); // pradėtas skelbimas laukia, kol bus užbaigtas
  },
  async profile(f) {
    await api('PATCH', '/me', { ...f, emailNotify: f.emailNotify === 'on' });
    toast('Išsaugota.');
    render(true);
  },
  async sizes(f, el) {
    const all = k => new FormData(el).getAll(k);
    await api('PUT', '/me/sizes', {
      who: f.who,
      size: all('size'),
      age: all('age'),
      shoe: [f.shoe0, f.shoe1],
      height: [f.height0, f.height1],
    });
    await refreshMe();
    toast('Dydžiai išsaugoti.');
    nav('');
  },
  async password(f, el) {
    await api('POST', '/me/password', f);
    el.reset();
    toast('Slaptažodis pakeistas, kiti įrenginiai atjungti.');
  },
};
