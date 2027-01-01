// Kategorijos ir kainos patarimas pagal panašius skelbimus.
import { api } from '../api.js';
import { eur } from '../format.js';
import { CATEGORIES, SUBS, fold, guess } from '../shared.js';
import { dynFields, formState } from './listing-form.js';
let timer,
  turn = 0;
export function hint(form, now = false) {
  clearTimeout(timer);
  const mine = ++turn;
  timer = setTimeout(
    async () => {
      const box = document.getElementById('hint'),
        title = form.title.value.trim();
      if (!box) return;
      if (title.length < 4) return box.replaceChildren();
      const p = new URLSearchParams({ title, category: form.category.value, sub: form.sub?.value ?? '' });
      const asked = form.category.value;
      let d = await api('GET', '/listing-hint?' + p).catch(() => null);
      if (!d || mine !== turn || !form.isConnected) return;
      let picked = '';
      // Parenkama tik kol žmogus kategorijos nepasirinko pats. Pirmiausia žiūrima į pavadinimo žodžius, tada į panašius skelbimus.
      const to = guess(fold(title)) ?? (d.category && { category: d.category, sub: d.sub ?? '' });
      const chosen = form.category.value && form.dataset.auto !== form.category.value;
      if (to && !chosen) {
        const dyn = document.getElementById('dyn'),
          same = form.category.value === to.category && (form.sub?.value ?? '') === to.sub;
        if (!same) {
          if (dyn.contains(document.activeElement)) return; // žmogus jau pildo laukus, jų neperpiešiame
          form.dataset.auto = form.category.value = to.category;
          dyn.innerHTML = dynFields({ ...formState(form), sub: to.sub });
        }
        picked = `<p>Parinkome kategoriją <b>${CATEGORIES[to.category]}${to.sub ? ` → ${SUBS[to.category][to.sub]}` : ''}</b>. Jei netinka, pakeiskite.</p>`;
      }
      box.innerHTML =
        picked +
        (d.price && (chosen || !to || to.category === (d.category ?? asked))
          ? `<p>Panašūs skelbimai kainuoja <b>${eur(d.price.low)}–${eur(d.price.high)}</b>, vidurinė kaina ${eur(d.price.mid)}. <span class="mute small">Pagal ${d.price.n} skelb.</span></p>`
          : '');
    },
    now ? 0 : 600,
  );
}
