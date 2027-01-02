// Kainų, datų ir teksto formatavimas.
import { isContact } from './shared.js';

export const esc = v =>
  String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export const eur = c =>
  c === 0
    ? 'Atiduodu'
    : new Intl.NumberFormat('lt-LT', { style: 'currency', currency: 'EUR', minimumFractionDigits: c % 100 ? 2 : 0 }).format(c / 100);

export const when = d =>
  new Intl.DateTimeFormat('lt-LT', { month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(d));

export const day = d => new Intl.DateTimeFormat('lt-LT', { year: 'numeric', month: 'long', day: 'numeric' }).format(new Date(d));

/** Artimas terminas be metų: „sausio 5 d.“ */
export const dayShort = d =>
  new Intl.DateTimeFormat('lt-LT', { month: 'long', day: 'numeric', timeZone: 'Europe/Vilnius' }).format(new Date(d));

/** „šiandien“, „vakar“, „prieš 3 d.“, o seniau – data. */
export const ago = d => {
  const mid = x => new Date(x).setHours(0, 0, 0, 0),
    n = Math.round((mid(Date.now()) - mid(d)) / 864e5);
  return n < 1 ? 'šiandien' : n === 1 ? 'vakar' : n < 14 ? `prieš ${n} d.` : day(d);
};

export const opts = (map, sel, first) =>
  (first ? `<option value="">${first}</option>` : '') +
  Object.entries(map)
    .map(([k, v]) => `<option value="${k}"${k === sel ? ' selected' : ''}>${v}</option>`)
    .join('');

export const priceOf = l =>
  l.category === 'darbas'
    ? `nuo ${eur(l.priceCents)}/${l.period ?? l.attrs?.period ?? 'mėn.'}`
    : l.priceCents === 0 && isContact(l.category, l.sub)
      ? 'Kaina sutartinė'
      : eur(l.priceCents) + (l.category === 'nt' && l.period ? '/' + l.period : '');

export const stars = n =>
  `<span class="stars" role="img" aria-label="${n} iš 5">${'★'.repeat(Math.round(n))}${'☆'.repeat(5 - Math.round(n))}</span>`;

export const euros = s => {
  const t = s.replace(/[\s€]/g, '').replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(t)) throw new Error('Kainą įveskite skaičiais, pvz., 25 arba 25,50.');
  return Math.round(Number(t) * 100);
};

/** Numeris, kurį telefone galima paspausti ir iškart skambinti. */
export const phoneLink = p => `<a href="tel:${esc(String(p).replace(/[^+\d]/g, ''))}">${esc(p)}</a>`;
