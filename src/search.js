// Viena paieškos taisyklė sąrašui ir išsaugotoms paieškoms.
import { RADII, placeOf, placesNear } from '../web/js/cities.js';
import { hasSizes, fold, CATEGORIES, CONDITIONS, DELIVERY, SUBS, attrsFor } from '../web/js/shared.js';
export const like = s => s.replace(/[\\%_]/g, '\\$&');
/** Prideda filtrus į where; reikšmės visada keliauja kaip parametrai per add(). */
export function filters(p, where, add) {
  const str = k => (typeof p[k] === 'string' ? p[k].replaceAll('\0', '').trim().slice(0, 100) : ''),
    num = k => {
      const n = Number(str(k));
      return str(k) && Number.isFinite(n) && n >= 0 ? n : null;
    };
  for (const w of fold(str('q')).split(/\s+/).filter(Boolean).slice(0, 8)) where.push(`l.search LIKE ${add(`%${like(w.slice(0, 40))}%`)}`);
  const cat = Object.hasOwn(CATEGORIES, str('category')) ? str('category') : '';
  if (cat) where.push(`l.category=${add(cat)}`);
  const sub = cat && Object.hasOwn(SUBS[cat] ?? {}, str('sub')) ? str('sub') : '';
  if (sub) where.push(`l.sub=${add(sub)}`);
  if (Object.hasOwn(CONDITIONS, str('condition'))) where.push(`l.condition=${add(str('condition'))}`);
  if (Object.hasOwn(DELIVERY, str('delivery'))) where.push(`${add(str('delivery'))} = ANY(l.delivery)`);
  // „Kaunas ir 25 km aplink“. Neatpažinus miesto ieškoma tik pagal pavadinimą.
  const at = RADII.includes(num('km')) && placeOf(str('city'));
  if (at) where.push(`l.place = ANY(${add(placesNear(at, num('km')))}::text[])`);
  else if (str('city')) where.push(`fold_lt(l.city) LIKE ${add(like(fold(str('city'))) + '%')}`);
  if (num('min') !== null) where.push(`l.price_cents >= ${add(Math.min(1e9, Math.round(num('min') * 100)))}`);
  if (num('max') !== null) where.push(`l.price_cents <= ${add(Math.min(1e9, Math.round(num('max') * 100)))}`);
  for (const a of attrsFor(cat, sub)) {
    // a.k yra tik iš mūsų sąrašo
    const f = `l.attrs->>'${a.k}'`,
      v = str('a_' + a.k);
    if (a.type === 'num')
      for (const [s, op] of [
        ['_min', '>='],
        ['_max', '<='],
      ]) {
        const n = num('a_' + a.k + s);
        if (n !== null) where.push(`(${f})::numeric ${op} ${add(n)}`);
      }
    else if (a.multi) {
      // Keli pasirinkimai atskiriami „|“: a_size=S|M
      const some = String(typeof p['a_' + a.k] === 'string' ? p['a_' + a.k] : '')
        .split('|')
        .filter(x => a.options.includes(x));
      if (some.length) where.push(`${f} = ANY(${add(some)})`);
      else if (v) where.push('false');
    } else if (v && a.options) where.push(`${f} = ${add(v)}`);
    else if (v) where.push(`fold_lt(${f}) LIKE ${add(`%${like(fold(v))}%`)}`);
  }
}
/** Prekės, tinkančios pagal žmogaus dydžius. Grąžina null, jei dydžiai nenurodyti. */
export function sizeFilter(s, add) {
  if (!hasSizes(s)) return null;
  const any = [],
    num = k => `(l.attrs->>'${k}')::numeric`,
    who = s.who ? ` AND coalesce(l.attrs->>'who','Visiems') = ANY(${add([s.who, 'Visiems'])})` : '';
  if (s.size?.length) any.push(`l.category='drabuziai' AND l.attrs->>'size' = ANY(${add(s.size)})${who}`);
  if (s.shoe) any.push(`l.category IN ('drabuziai','vaikams') AND ${num('shoe')} BETWEEN ${add(s.shoe[0])} AND ${add(s.shoe[1])}${who}`);
  if (s.age?.length) any.push(`l.category='vaikams' AND l.attrs->>'age' = ANY(${add(s.age)})`);
  if (s.height) any.push(`l.category='vaikams' AND ${num('height')} BETWEEN ${add(s.height[0])} AND ${add(s.height[1])}`);
  return `(${any.map(x => `(${x})`).join(' OR ')})`;
}
export const FILTER_KEYS = p => [
  'q',
  'category',
  'sub',
  'condition',
  'delivery',
  'city',
  'km',
  'min',
  'max',
  ...attrsFor(p.category, p.sub).flatMap(a => (a.type === 'num' ? [`a_${a.k}_min`, `a_${a.k}_max`] : ['a_' + a.k])),
];
