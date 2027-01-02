// Atpažįsta miestą skelbimuose, kurie įrašyti dar be jo (seni ar įkelti ne per svetainę).
import { q } from './db.js';
import { placeOf } from '../web/js/cities.js';
export async function fillPlaces() {
  for (;;) {
    const { rows } = await q('SELECT DISTINCT city FROM listings WHERE place IS NULL LIMIT 500');
    if (!rows.length) return;
    await q(
      'UPDATE listings l SET place=x.place FROM unnest($1::text[], $2::text[]) AS x(city, place) WHERE l.place IS NULL AND l.city=x.city',
      [rows.map(r => r.city), rows.map(r => placeOf(r.city))],
    );
  }
}
