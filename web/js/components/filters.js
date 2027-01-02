// Paieškos filtrai: adreso eilutė iš formos ir kiek skelbimų bus rasta dar nepaspaudus mygtuko.
import { api } from '../api.js';

export function filterParams(f) {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(f))
    if (v.trim() && !(k === 'km' && !f.city?.trim()) && !(k === 'sort' && v === 'new'))
      sp.set(k, /^(min|max)$|_(min|max)$/.test(k) ? v.replace(',', '.').trim() : v.trim());
  return sp;
}
export const showLabel = d => `Rodyti (${d.more ? 'daugiau kaip ' : ''}${d.total})`;
let wait,
  turn = 0;
export function countFilters(form) {
  clearTimeout(wait);
  const my = ++turn;
  wait = setTimeout(async () => {
    const d = await api('GET', '/listings?' + filterParams(Object.fromEntries(new FormData(form)))).catch(() => null),
      b = form.querySelector('button.b');
    if (d && my === turn && b?.isConnected) b.textContent = showLabel(d);
  }, 350);
}
