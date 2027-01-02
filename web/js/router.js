// Adresai ir puslapių piešimas.
import { features, refreshMe } from './api.js';
import { esc } from './format.js';
import P from './pages/index.js';
import { DEMO, back, root, state } from './state.js';
import { act, empty, go, page } from './ui.js';

export function nav(p, replace) {
  if (DEMO) {
    if (!replace && state.path !== p) back.push(state.path);
    state.path = p;
    return render();
  }
  if (replace || p === state.path) history.replaceState(null, '', '/' + p);
  else {
    history.replaceState({ y: scrollY }, '');
    history.pushState(null, '', '/' + p);
  }
  state.path = p;
  return render();
}

/** Pakeičia adresą neperpiešdama puslapio. */
export const rename = p => {
  if (!DEMO) history.replaceState(null, '', '/' + p);
  state.path = p;
};

export const here = () => location.pathname.slice(1) + location.search;

export const needLogin = () => {
  if (state.me) return false;
  state.afterLogin = state.path;
  nav('prisijungti');
  return true;
};

export const PRIVATE = [
  'ikelti',
  'redaguoti',
  'mano',
  'megstami',
  'zinutes',
  'pokalbis',
  'uzsakymai',
  'uzsakymas',
  'pranesimai',
  'paskyra',
  'admin',
  'tikrinti',
  'nuotraukos',
  'gincas',
  'programele',
  'mokesciai',
  'duomenys',
  'sauga',
  'paieskos',
  'statistika',
  'bandomasis-mokejimas',
  'krepselis',
  'pasiulymai',
  'mano-parduotuve',
  'sekami',
  'dydziai',
  'juodrasciai',
  'daug',
  'importas',
  'balansas',
];

/** Prisijungimo žingsniai: juose nepamirštama, kur žmogus norėjo patekti. */
const AUTH = ['prisijungti', 'registracija', 'pamirsau', 'taisykles'];

export async function render(keep) {
  const my = ++state.turn;
  clearInterval(state.timer);
  const [p, qs = ''] = state.path.split('?'),
    [name, id] = p.split('/'),
    fn = Object.hasOwn(P, name) ? P[name] : null;
  try {
    await Promise.all([refreshMe(), features()]);
    if (my !== state.turn) return;
    if (!state.me && PRIVATE.includes(name)) {
      state.afterLogin = state.path;
      return nav('prisijungti', true);
    }
    if (state.me && ['prisijungti', 'registracija'].includes(name)) return nav('', true);
    if (!AUTH.includes(name)) {
      state.afterLogin = '';
      if (!state.me) state.last = state.path;
    }
    if (!fn) throw Object.assign(new Error('Tokio puslapio nėra.'), { status: 404 });
    const draw = await fn(id, new URLSearchParams(qs));
    if (my !== state.turn) return;
    const y = scrollY;
    state.view = {};
    state.failed = false;
    draw();
    if (keep === true) scrollTo(0, y);
    else if (name !== 'pokalbis') scrollTo(0, typeof keep === 'number' ? keep : 0);
    const h = root.querySelector('h1');
    document.title = name && h ? `${h.textContent} – SKELBORA` : 'SKELBORA – skelbimai Lietuvoje';
    state.onPage?.();
  } catch (e) {
    if (my === state.turn) {
      state.failed = e.status !== 404;
      page(
        '<h1 class="sr">Puslapio parodyti nepavyko</h1>' +
          empty(
            esc(e.message),
            e.status === 404
              ? go('', 'Į pradžią', 'b') + go('paieska', 'Ieškoti skelbimų')
              : act('retry', 'Bandyti dar kartą') + go('', 'Į pradžią'),
          ),
      );
    }
  }
}
