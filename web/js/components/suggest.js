// Paieškos pasiūlymai rašant: kategorijos iš naršyklės, pavadinimai iš serverio.
import { api } from '../api.js';
import { esc } from '../format.js';
import { forgetWords, recentWords } from './recent.js';
import { nav } from '../router.js';
import { CATEGORIES, SUBS, fold, isOther } from '../shared.js';

let wait,
  turn = 0;
const boxOf = input => input.parentElement.querySelector('.sug');
export function closeSuggest(input) {
  turn++;
  clearTimeout(wait);
  boxOf(input)?.remove();
  input.setAttribute('aria-expanded', 'false');
  input.removeAttribute('aria-activedescendant');
}
const categories = q =>
  [
    ...Object.entries(CATEGORIES).map(([k, t]) => [t, `paieska?category=${k}`, 'Kategorija']),
    ...Object.entries(SUBS).flatMap(([c, subs]) =>
      Object.entries(subs)
        .filter(([, t]) => !isOther(t))
        .map(([s, t]) => [t, `paieska?category=${c}&sub=${s}`, CATEGORIES[c]]),
    ),
  ]
    .filter(([t]) =>
      fold(t)
        .split(/\s+/)
        .some(w => w.startsWith(q)),
    )
    .slice(0, 4);

/** Eilutė be adreso išvalo paskutines paieškas. */
function draw(input, rows) {
  boxOf(input)?.remove();
  input.setAttribute('aria-expanded', String(rows.length > 0));
  if (!rows.length) return;
  input.insertAdjacentHTML(
    'afterend',
    `<ul class="sug" id="sug" role="listbox" aria-label="Pasiūlymai">${rows.map(([t, to, tag], i) => `<li role="option" id="sug-${i}" aria-selected="false" data-to="${esc(to)}"><span>${t}</span>${tag && `<span class="mute small">${tag}</span>`}</li>`).join('')}</ul>`,
  );
}
export const choose = (to, input) => {
  if (to) return nav(to);
  forgetWords();
  closeSuggest(input);
};
export function suggest(input) {
  clearTimeout(wait);
  const q = fold(input.value).trim(),
    my = ++turn;
  if (!q) {
    closeSuggest(input);
    const past = recentWords();
    if (past.length && document.activeElement === input)
      draw(input, [
        ...past.map(t => [esc(t), 'paieska?q=' + encodeURIComponent(t), 'Ieškota']),
        ['<span class="mute">Išvalyti paskutines paieškas</span>', '', ''],
      ]);
    return;
  }
  if (q.length < 2) return closeSuggest(input);
  wait = setTimeout(async () => {
    const { items } = await api('GET', '/suggest?q=' + encodeURIComponent(input.value.trim())).catch(() => ({ items: [] }));
    if (my !== turn || !input.isConnected) return;
    const rows = [
      ...categories(q).map(([t, to, tag]) => [esc(t), to, tag]),
      ...items.map(t => [esc(t), 'paieska?q=' + encodeURIComponent(t), '']),
    ];
    draw(input, rows);
  }, 160);
}
/** Rodyklės renkasi, Enter atidaro, Esc uždaro. Grąžina true, jei klavišas panaudotas. */
export function suggestKey(e) {
  const list = [...(boxOf(e.target)?.children ?? [])];
  if (!list.length) return false;
  const at = list.findIndex(x => x.ariaSelected === 'true');
  if (e.key === 'Escape') closeSuggest(e.target);
  else if (e.key === 'Enter' && at >= 0) choose(list[at].dataset.to, e.target);
  else if (['ArrowDown', 'ArrowUp'].includes(e.key)) {
    const next = (at + (e.key === 'ArrowDown' ? 1 : at < 0 ? 0 : -1) + list.length) % list.length;
    list.forEach((x, i) => x.setAttribute('aria-selected', String(i === next)));
    e.target.setAttribute('aria-activedescendant', list[next].id);
    list[next].scrollIntoView({ block: 'nearest' });
  } else return false;
  return true;
}
