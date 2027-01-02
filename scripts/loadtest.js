import { createHash } from 'node:crypto';
// Greičio bandymas: TEST_DATABASE_URL=... node scripts/loadtest.js [skelbimų kiekis]. Bazė ištrinama!
const url = process.env.TEST_DATABASE_URL;
if (!url || !new URL(url).pathname.includes('test')) throw new Error('Reikia testinės bazės.');
Object.assign(process.env, { DATABASE_URL: url, RATE_LIMIT: 'off' });
const N = Number(process.argv[2]) || 50000,
  { q, pool } = await import('../src/db.js'),
  { migrate } = await import('../src/migrate.js'),
  { app } = await import('../src/app.js');
await q('DROP SCHEMA public CASCADE');
await q('CREATE SCHEMA public');
await migrate(() => {});
await q(`INSERT INTO users (email, password_hash, name) SELECT 'u'||i||'@example.com', 'x', 'U'||i FROM generate_series(1,1000) i`);
await q(
  `WITH u AS (SELECT array_agg(id) AS a FROM users), w AS (SELECT ARRAY['medinis','stalas','kėdė','dviratis','telefonas','žalia','sofa','lempa','gitara','striukė','vaikiškas','naujas','odinis','lova','spinta','automobilis','ratai','knyga','batai','kompiuteris'] AS a, ARRAY['transportas','elektronika','telefonai','namai','drabuziai','vaikams','sportas','irankiai','hobis','knygos','gyvunams','sodas'] AS c, ARRAY['Vilnius','Kaunas','Klaipėda','Šiauliai','Panevėžys'] AS m)
  INSERT INTO listings (seller_id, title, description, price_cents, category, condition, city, delivery, attrs, created_at)
  SELECT u.a[1+(random()*999)::int], w.a[1+(random()*19)::int]||' '||w.a[1+(random()*19)::int]||' '||i, repeat(w.a[1+(random()*19)::int]||' geros būklės prekė ', 8), (random()*100000)::int, w.c[1+(random()*11)::int], 'good', w.m[1+(random()*4)::int], '{pickup}', jsonb_build_object('size', (ARRAY['S','M','L','XL'])[1+(random()*3)::int], 'shoe', 36+(random()*10)::int), now() - random() * interval '50 days' FROM generate_series(1,$1::int) i, u, w`,
  [N],
);
await (await import('../src/places.js')).fillPlaces();
await q('VACUUM ANALYZE');
await q(
  `INSERT INTO favorites (user_id, listing_id) SELECT u.id, l.id FROM (SELECT id FROM users LIMIT 100) u CROSS JOIN LATERAL (SELECT id FROM listings WHERE u.id IS NOT NULL ORDER BY random() LIMIT 20) l ON CONFLICT DO NOTHING`,
);
await q(
  `INSERT INTO follows (user_id, shop_id) SELECT a.id, b.id FROM (SELECT id FROM users LIMIT 100) a, (SELECT id FROM users OFFSET 200 LIMIT 30) b`,
);
// Prisijungęs žmogus su dydžiais, įsimintais skelbimais ir sekamais pardavėjais.
const me = (
  await q(
    `UPDATE users SET city='Vilnius', sizes='{"who":"","size":["M","L"],"shoe":[40,42],"age":[],"height":null}' WHERE id=(SELECT user_id FROM follows LIMIT 1) RETURNING id`,
  )
).rows[0].id;
await q(`INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1,$2,now()+interval '1 day')`, [
  createHash('sha256').update('x'.repeat(32)).digest('hex'),
  me,
]);
const server = app.listen(0);
await new Promise(r => server.once('listening', r));
const base = `http://localhost:${server.address().port}`,
  id = (await q('SELECT id FROM listings LIMIT 1')).rows[0].id;
console.log(`Skelbimų: ${N}. 400 užklausų po 20 vienu metu:`);
for (const [n, p] of [
  ['Pradžia', '/api/listings'],
  ['Kategorija', '/api/listings?category=namai'],
  ['Paieška', '/api/listings?q=' + encodeURIComponent('kede zalia')],
  ['Filtrai', '/api/listings?city=Kaunas&min=50&max=200&sort=cheap'],
  ['Skelbimas', '/api/listings/' + id],
  ['Panašūs', `/api/listings/${id}/similar`],
  ['Jūsų dydžio', '/api/listings?mysize=1'],
  ['Aplink Kauną 25 km', '/api/listings?city=Kaunas&km=25'],
  ['Artimiausi', '/api/listings?city=Kaunas&km=100&sort=near'],
  ['Artimiausi visoje šalyje', '/api/listings?sort=near'],
  ['Reta vietovė', '/api/listings?city=Nida&km=10'],

  ['Jums', '/api/for-me'],
  ['Sekami', '/api/listings?followed=1'],
  ['Profilis', '/api/users/' + me],
  ['Puslapis Google', '/skelbimas/' + id],
]) {
  const t = [],
    start = performance.now();
  let left = 400,
    bad = 0;
  await Promise.all(
    Array.from({ length: 20 }, async () => {
      while (left-- > 0) {
        const s = performance.now(),
          r = await fetch(base + p, { headers: { cookie: 'sid=' + 'x'.repeat(32) } });
        await r.arrayBuffer();
        if (!r.ok) bad++;
        t.push(performance.now() - s);
      }
    }),
  );
  t.sort((a, b) => a - b);
  console.log(
    `${n.padEnd(16)} mediana ${t[200].toFixed(0).padStart(5)} ms, 95 % per ${t[380].toFixed(0).padStart(5)} ms, ${((400 / (performance.now() - start)) * 1000).toFixed(0).padStart(5)} užkl./s, klaidų ${bad}`,
  );
}
server.close();
server.closeAllConnections();
await pool.end();
