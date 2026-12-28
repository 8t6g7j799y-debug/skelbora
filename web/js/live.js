// Naujienos iš karto, kol svetainė atidaryta ir matoma. Kai ji nematoma, praneša telefonas (sw.js).
import { refreshMe } from './api.js';
import { reloadChat } from './pages/messages.js';
import { nav, render } from './router.js';
import { state } from './state.js';
import { badges } from './ui.js';
let source = null,
  owner = null;
/** Žmogus ką nors pildo: puslapio perpiešti negalima. */
const busy = () =>
  !!document.querySelector('dialog[open]') ||
  /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName) ||
  [...document.querySelectorAll('main textarea, main input:not([type=checkbox]):not([type=radio]):not([type=hidden])')].some(
    x => x.value !== x.defaultValue,
  );
const LISTS = { chat: ['zinutes'], note: ['uzsakymai', 'pranesimai', 'pasiulymai', 'balansas'] };
async function news(type, link) {
  try {
    const here = state.path.split('?')[0];
    if (link === here && here.startsWith('pokalbis/')) {
      await reloadChat();
    } else if ((link === here || LISTS[type].includes(here)) && !busy()) return render(true);
    await refreshMe();
    badges();
  } catch {
    /* pasitikrins kitą kartą */
  }
}
const stop = () => {
  source?.close();
  source = owner = null;
  state.live = false;
};
/** Kviečiama po kiekvieno puslapio ir grįžus į langą. */
export function connect() {
  const me = state.me?.id ?? null;
  if (document.hidden || !me) return stop();
  if (source && owner === me && source.readyState !== EventSource.CLOSED) return;
  stop();
  owner = me;
  source = new EventSource('/api/live');
  source.onopen = () => {
    state.live = true;
  };
  source.onerror = () => {
    state.live = false;
  };
  for (const t of ['chat', 'note']) source.addEventListener(t, e => news(t, JSON.parse(e.data).link));
}
export function startLive() {
  // Paštą patvirtinus kitame lange, grįžus priminimas dingsta pats.
  document.addEventListener('visibilitychange', async () => {
    if (document.hidden || !state.me || state.me.emailVerified) return;
    await refreshMe().catch(() => {});
    if (state.me?.emailVerified) document.querySelector('.note [data-act=resend]')?.closest('.note').remove();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return stop();
    connect();
    if (!state.me) return;
    // Grįžus atnaujinami tik puslapiai, kuriuose per tą laiką galėjo kas nors pasikeisti.
    const here = state.path.split('?')[0],
      chat = here.startsWith('pokalbis/') || here === 'zinutes';
    news(chat ? 'chat' : 'note', chat || here.startsWith('uzsakymas/') ? here : '');
  });
  navigator.serviceWorker?.addEventListener('message', e => {
    if (typeof e.data?.go === 'string') nav(e.data.go);
  });
}
