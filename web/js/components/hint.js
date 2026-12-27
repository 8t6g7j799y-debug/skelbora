// Kategorijos ir kainos patarimas pagal panašius skelbimus.
import { api } from '../api.js';
import { eur } from '../format.js';
import { CATEGORIES } from '../shared.js';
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
      let d = await api('GET', '/listing-hint?' + p).catch(() => null);
      if (!d || mine !== turn || !form.isConnected) return;
      let picked = '';
      if (d.category && !form.category.value) {
        // Parenkama tik kol žmogus kategorijos nepasirinko pats.
        form.category.value = d.category;
        document.getElementById('dyn').innerHTML = dynFields(formState(form));
        picked = `<p>Parinkome kategoriją <b>${CATEGORIES[d.category]}</b>. Jei netinka, pakeiskite.</p>`;
      }
      box.innerHTML =
        picked +
        (d.price
          ? `<p>Panašūs skelbimai kainuoja <b>${eur(d.price.low)}–${eur(d.price.high)}</b>, vidurinė kaina ${eur(d.price.mid)}. <span class="mute small">Pagal ${d.price.n} skelb.</span></p>`
          : '');
    },
    now ? 0 : 600,
  );
}
