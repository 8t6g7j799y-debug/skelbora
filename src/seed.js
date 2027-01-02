import { randomBytes } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { pool, tx } from './db.js';
import { hashPassword } from './lib.js';
import { ABOUT, USERS, LISTINGS, SHOPS } from '../scripts/demo-data.js';
export async function seed(password) {
  if (process.env.NODE_ENV === 'production') throw new Error('Pavyzdinių duomenų į produkciją kelti negalima.');
  const hash = await hashPassword(password);
  await tx(async c => {
    if ((await c.query('SELECT 1 FROM users LIMIT 1')).rowCount)
      throw new Error('Bazėje jau yra naudotojų, todėl pavyzdiniai duomenys nekeliami.');
    const ids = {};
    for (const u of USERS)
      ids[u.key] = (
        await c.query(
          `INSERT INTO users (email,password_hash,name,city,phone,seller_type,company_name,company_code,role,business_address,email_verified_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,now()) RETURNING id`,
          [
            u.email,
            hash,
            u.name,
            u.city,
            u.phone,
            u.sellerType,
            u.companyName ?? '',
            u.companyCode ?? '',
            u.role ?? 'user',
            u.businessAddress ?? '',
          ],
        )
      ).rows[0].id;
    for (const [k, v] of Object.entries(ABOUT)) await c.query('UPDATE users SET about=$2, seen_at=now() WHERE id=$1', [ids[k], v]);
    for (const [i, l] of LISTINGS.entries())
      await c.query(
        `INSERT INTO listings (seller_id,title,description,price_cents,category,condition,city,delivery,attrs,sub,stock,multi,created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8, $10, $11, $12, $13, now() - $9 * interval '7 hours')`,
        [
          ids[l.seller],
          l.title,
          l.description,
          l.priceCents,
          l.category,
          l.condition,
          l.city,
          l.delivery,
          i,
          JSON.stringify(l.attrs),
          l.sub,
          l.stock,
          l.stock > 1,
        ],
      );
    for (const s of SHOPS)
      await c.query('INSERT INTO shops (user_id, slug, name, about, field) VALUES ($1,$2,$3,$4,$5)', [
        ids[s.key],
        s.slug,
        s.name,
        s.about,
        s.field,
      ]);
  });
  return USERS.map(u => u.email);
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const password = process.env.SEED_PASSWORD || randomBytes(6).toString('hex');
  try {
    console.log(`Pavyzdiniai naudotojai: ${(await seed(password)).join(', ')}\nVisų slaptažodis: ${password}`);
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  }
  await pool.end();
}
