// Tikri puslapių adresai: paieškos sistemos ir socialiniai tinklai gauna pavadinimą, aprašymą ir turinį be JavaScript.
import { Router } from 'express';
import { readFile } from 'node:fs/promises';
import { q } from './db.js';
import { isUuid } from './lib.js';
import { origin } from './mail.js';
import { CATEGORIES, CONDITIONS, ATTRS } from '../web/js/shared.js';
const r = Router(), html = await readFile(new URL('../web/index.html', import.meta.url), 'utf8');
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const PRIVATE = ['ikelti', 'redaguoti', 'mano', 'megstami', 'zinutes', 'pokalbis', 'uzsakymai', 'uzsakymas', 'pranesimai', 'paskyra', 'admin', 'prisijungti', 'registracija', 'pamirsau', 'atkurti', 'patvirtinti', 'pakeisti-pasta', 'apeliacija', 'paieskos', 'sauga', 'statistika', 'bandomasis-mokejimas'];
const short = s => { const t = s.replace(/\s+/g, ' ').trim(); return t.length > 155 ? t.slice(0, 154) + '…' : t; };

function send(res, { status = 200, title = 'SKELBORA – skelbimai Lietuvoje', desc = 'Pirkite ir parduokite Lietuvoje: skelbimai, žinutės ir užsakymai vienoje vietoje.', path = '', image, index = true, body = '', data }) {
  const url = `${origin()}/${path}`;
  const head = `<title>${esc(title)}</title>\n<meta name="description" content="${esc(desc)}">\n${index ? `<link rel="canonical" href="${esc(url)}">` : '<meta name="robots" content="noindex">'}
<meta property="og:site_name" content="SKELBORA"><meta property="og:locale" content="lt_LT"><meta property="og:type" content="website"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${esc(url)}">${image ? `<meta property="og:image" content="${esc(origin() + image)}">` : ''}
${data ? `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>` : ''}`;
  res.status(status).set('Cache-Control', 'no-cache').type('html').send(html.replace('<!--head-->', () => head).replace('<!--body-->', () => body));
}
const latest = async (category) => {
  const { rows } = await q(`SELECT l.id, l.title, l.price_cents AS p, l.city FROM listings l JOIN users u ON u.id=l.seller_id WHERE l.status='active' AND u.status='active' AND ($1::text IS NULL OR l.category=$1) ORDER BY l.created_at DESC LIMIT 24`, [category]);
  return `<ul>${rows.map(l => `<li><a href="/skelbimas/${l.id}">${esc(l.title)}</a>, ${(l.p / 100).toFixed(2)} €, ${esc(l.city)}</li>`).join('')}</ul>`;
};
r.get('/', async (req, res) => send(res, { body: `<h1>Pirkite ir parduokite Lietuvoje</h1><ul>${Object.entries(CATEGORIES).map(([k, v]) => `<li><a href="/paieska?category=${k}">${v}</a></li>`).join('')}</ul>${await latest(null)}` }));
r.get('/paieska', async (req, res) => {
  const c = typeof req.query.category === 'string' && Object.hasOwn(CATEGORIES, req.query.category) ? req.query.category : null, name = c ? CATEGORIES[c] : 'Skelbimai';
  // Indeksuojamos tik kategorijos, o ne begalinės filtrų kombinacijos.
  send(res, { title: `${name} – SKELBORA`, desc: `${name}: skelbimai visoje Lietuvoje.`, path: 'paieska' + (c ? '?category=' + c : ''), index: Object.keys(req.query).every(k => k === 'category'), body: `<h1>${name}</h1>${await latest(c)}` });
});
r.get('/skelbimas/:id', async (req, res) => {
  const { rows: [l] } = isUuid(req.params.id) ? await q(`SELECT l.*, u.name AS seller, u.seller_type, (SELECT '/uploads/'||file FROM listing_images WHERE listing_id=l.id ORDER BY position, created_at LIMIT 1) AS image
    FROM listings l JOIN users u ON u.id=l.seller_id WHERE l.id=$1 AND l.status IN ('active','reserved','sold') AND u.status='active'`, [req.params.id]) : { rows: [] };
  if (!l) return send(res, { status: 404, title: 'Skelbimas nerastas – SKELBORA', index: false, body: '<h1>Skelbimas nerastas</h1>' });
  const price = (l.price_cents / 100).toFixed(2), url = `${origin()}/skelbimas/${l.id}`;
  send(res, { title: `${l.title}, ${price} €, ${l.city} – SKELBORA`, desc: short(l.description), path: 'skelbimas/' + l.id, image: l.image, index: l.status !== 'sold',
    body: `<h1>${esc(l.title)}</h1><p>${price} €. ${CONDITIONS[l.condition]}. ${esc(l.city)}</p>${l.image ? `<img src="${l.image}" alt="${esc(l.title)}" width="600">` : ''}${Object.keys(l.attrs).length ? `<ul>${(ATTRS[l.category] ?? []).filter(a => a.k in l.attrs).map(a => `<li>${a.label}: ${esc(l.attrs[a.k])}</li>`).join('')}</ul>` : ''}<p>${esc(l.description)}</p><p>Pardavėjas: ${esc(l.seller)}</p>`,
    data: { '@context': 'https://schema.org', '@type': 'Product', name: l.title, description: l.description, category: CATEGORIES[l.category], ...(l.image && { image: origin() + l.image }),
      offers: { '@type': 'Offer', url, price, priceCurrency: 'EUR', availability: `https://schema.org/${l.status === 'active' ? 'InStock' : l.status === 'reserved' ? 'LimitedAvailability' : 'SoldOut'}`, itemCondition: `https://schema.org/${l.condition === 'new' ? 'NewCondition' : 'UsedCondition'}` } } });
});
r.get('/taisykles', (req, res) => send(res, { title: 'Taisyklės ir privatumas – SKELBORA', path: 'taisykles' }));
r.get('/pardavejas/:id', (req, res) => send(res, { title: 'Pardavėjas – SKELBORA', index: false })); // žmonių profilių paieškos sistemoms nesiūlome
r.get(PRIVATE.flatMap(p => [`/${p}`, `/${p}/:id`]), (req, res) => send(res, { index: false }));
r.get('/robots.txt', (req, res) => res.type('text').send(`User-agent: *\nDisallow: /api/\n\nSitemap: ${origin()}/sitemap.xml\n`));
r.get('/sitemap.xml', async (req, res) => {
  const { rows } = await q(`SELECT l.id, l.updated_at AS t FROM listings l JOIN users u ON u.id=l.seller_id WHERE l.status='active' AND u.status='active' ORDER BY l.updated_at DESC LIMIT 45000`);
  const urls = ['', 'paieska', 'taisykles', ...Object.keys(CATEGORIES).map(c => 'paieska?category=' + c)].map(p => `<url><loc>${origin()}/${p}</loc></url>`).concat(rows.map(l => `<url><loc>${origin()}/skelbimas/${l.id}</loc><lastmod>${l.t.toISOString()}</lastmod></url>`));
  res.type('application/xml').send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.join('')}</urlset>`);
});
export const missing = (req, res) => send(res, { status: 404, title: 'Puslapis nerastas – SKELBORA', index: false, body: '<h1>Puslapis nerastas</h1>' });
export default r;
