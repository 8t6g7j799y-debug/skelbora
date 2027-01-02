// Tikri puslapių adresai: paieškos sistemos ir socialiniai tinklai gauna pavadinimą, aprašymą ir turinį be JavaScript.
import { Router } from 'express';
import { readFile } from 'node:fs/promises';
import { q } from './db.js';
import { isUuid } from './lib.js';
import { origin, LOCAL, localMail } from './mail.js';
import { STAGING, company } from './company.js';
import { features } from './providers/index.js';
import { how, howSafe } from '../web/js/how.js';
import { termsHtml } from '../web/js/terms.js';
import { CATEGORIES, CONDITIONS, SUBS, attrsFor, isContact } from '../web/js/shared.js';
const r = Router(),
  html = await readFile(new URL('../web/index.html', import.meta.url), 'utf8');
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const PRIVATE = [
  'ikelti',
  'redaguoti',
  'mano',
  'megstami',
  'sekami',
  'dydziai',
  'juodrasciai',
  'daug',
  'zinutes',
  'pokalbis',
  'uzsakymai',
  'uzsakymas',
  'pranesimai',
  'paskyra',
  'admin',
  'tikrinti',
  'nuotraukos',
  'gincas',
  'programele',
  'mokesciai',
  'duomenys',
  'prisijungti',
  'registracija',
  'pamirsau',
  'atkurti',
  'patvirtinti',
  'pakeisti-pasta',
  'apeliacija',
  'paieskos',
  'sauga',
  'statistika',
  'bandomasis-mokejimas',
  'krepselis',
  'pasiulymai',
  'mano-parduotuve',
  'importas',
  'balansas',
  'bandymas',
];
const short = s => {
  const t = s.replace(/\s+/g, ' ').trim();
  return t.length > 155 ? t.slice(0, 154) + '…' : t;
};

function send(
  res,
  {
    status = 200,
    title = 'SKELBORA – skelbimai Lietuvoje',
    desc = 'Pirkite ir parduokite Lietuvoje: skelbimai, žinutės ir užsakymai vienoje vietoje.',
    path = '',
    image,
    index = true,
    body = '',
    data,
  },
) {
  const url = `${origin()}/${path}`;
  const head = `<title>${esc(title)}</title>\n<meta name="description" content="${esc(desc)}">\n${index ? `<link rel="canonical" href="${esc(url)}">` : '<meta name="robots" content="noindex">'}
<meta property="og:site_name" content="SKELBORA"><meta property="og:locale" content="lt_LT"><meta property="og:type" content="website"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${esc(url)}"><meta property="og:image" content="${esc(origin() + (image || '/share.png'))}">${image ? '' : '<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">'}<meta name="twitter:card" content="summary_large_image">
${data ? `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>` : ''}`;
  res
    .status(status)
    .set('Cache-Control', 'no-cache')
    .type('html')
    .send(html.replace('<!--head-->', () => head).replace('<!--body-->', () => body));
}
const latest = async (category, sub = null) => {
  const { rows } = await q(
    `SELECT l.id, l.title, l.price_cents AS p, l.city FROM listings l JOIN users u ON u.id=l.seller_id WHERE l.status='active' AND u.status='active' AND ($1::text IS NULL OR l.category=$1) AND ($2::text IS NULL OR l.sub=$2) ORDER BY l.created_at DESC LIMIT 24`,
    [category, sub],
  );
  return `<ul>${rows.map(l => `<li><a href="/skelbimas/${l.id}">${esc(l.title)}</a>, ${(l.p / 100).toFixed(2)} €, ${esc(l.city)}</li>`).join('')}</ul>`;
};
r.get('/', async (req, res) =>
  send(res, {
    body: `<h1>Pirkite ir parduokite Lietuvoje</h1><ul>${Object.entries(CATEGORIES)
      .map(([k, v]) => `<li><a href="/paieska?category=${k}">${v}</a></li>`)
      .join('')}</ul>${await latest(null)}`,
  }),
);
r.get('/paieska', async (req, res) => {
  const c = typeof req.query.category === 'string' && Object.hasOwn(CATEGORIES, req.query.category) ? req.query.category : null,
    subs = (c && SUBS[c]) || {},
    sub = typeof req.query.sub === 'string' && Object.hasOwn(subs, req.query.sub) ? req.query.sub : null,
    name = sub ? subs[sub] : c ? CATEGORIES[c] : 'Skelbimai';
  // Indeksuojamos tik kategorijos ir pogrupiai, o ne begalinės filtrų kombinacijos.
  send(res, {
    title: `${name} – SKELBORA`,
    desc: `${name}: skelbimai visoje Lietuvoje.`,
    path: 'paieska' + (c ? '?category=' + c + (sub ? '&sub=' + sub : '') : ''),
    index: Object.keys(req.query).every(k => k === 'category' || (k === 'sub' && sub)),
    body: `<h1>${name}</h1>${
      c && !sub
        ? `<ul>${Object.entries(subs)
            .map(([k, t]) => `<li><a href="/paieska?category=${c}&amp;sub=${k}">${t}</a></li>`)
            .join('')}</ul>`
        : ''
    }${await latest(c, sub)}`,
  });
});
r.get('/skelbimas/:id', async (req, res) => {
  const {
    rows: [l],
  } = isUuid(req.params.id)
    ? await q(
        `SELECT l.*, u.name AS seller, u.seller_type, (SELECT '/uploads/'||file FROM listing_images WHERE listing_id=l.id ORDER BY position, created_at LIMIT 1) AS image
    FROM listings l JOIN users u ON u.id=l.seller_id WHERE l.id=$1 AND l.status IN ('active','reserved','sold') AND u.status='active'`,
        [req.params.id],
      )
    : { rows: [] };
  if (!l) return send(res, { status: 404, title: 'Skelbimas nerastas – SKELBORA', index: false, body: '<h1>Skelbimas nerastas</h1>' });
  const price = (l.price_cents / 100).toFixed(2),
    url = `${origin()}/skelbimas/${l.id}`;
  send(res, {
    title: `${l.title}, ${price} €, ${l.city} – SKELBORA`,
    desc: short(l.description),
    path: 'skelbimas/' + l.id,
    image: l.image,
    index: l.status !== 'sold',
    body: `<h1>${esc(l.title)}</h1><p>${price} €. ${CONDITIONS[l.condition] ? CONDITIONS[l.condition] + '. ' : ''}${esc(l.city)}</p>${l.image ? `<img src="${l.image}" alt="${esc(l.title)}" width="600">` : ''}${
      Object.keys(l.attrs).length
        ? `<ul>${attrsFor(l.category, l.sub)
            .filter(a => a.k in l.attrs)
            .map(a => `<li>${a.label}: ${esc(l.attrs[a.k])}</li>`)
            .join('')}</ul>`
        : ''
    }<p>${esc(l.description)}</p><p>Pardavėjas: ${esc(l.seller)}</p>`,
    data: isContact(l.category, l.sub)
      ? undefined
      : {
          '@context': 'https://schema.org',
          '@type': 'Product',
          name: l.title,
          description: l.description,
          category: CATEGORIES[l.category],
          ...(l.image && { image: origin() + l.image }),
          offers: {
            '@type': 'Offer',
            url,
            price,
            priceCurrency: 'EUR',
            availability: `https://schema.org/${l.status === 'active' ? 'InStock' : l.status === 'reserved' ? 'LimitedAvailability' : 'SoldOut'}`,
            itemCondition: `https://schema.org/${l.condition === 'new' ? 'NewCondition' : 'UsedCondition'}`,
          },
        },
  });
});
r.get('/imones', async (req, res) => {
  const { rows } = await q(
    `SELECT s.slug, s.name, u.city FROM shops s JOIN users u ON u.id=s.user_id WHERE u.status='active' ORDER BY s.name LIMIT 200`,
  );
  send(res, {
    title: 'Parduotuvės, įmonės ir ūkininkai – SKELBORA',
    desc: 'SKELBORA pardavėjų katalogas: Lietuvos įmonės, ūkininkai ir parduotuvės.',
    path: 'imones',
    index: !Object.keys(req.query).length,
    body: `<h1>Parduotuvės, įmonės ir ūkininkai</h1><ul>${rows.map(s => `<li><a href="/parduotuve/${s.slug}">${esc(s.name)}</a>, ${esc(s.city)}</li>`).join('')}</ul>`,
  });
});
r.get('/parduotuve/:slug', async (req, res) => {
  const {
    rows: [s],
  } = await q(`SELECT s.*, u.city FROM shops s JOIN users u ON u.id=s.user_id WHERE s.slug=$1 AND u.status='active'`, [req.params.slug]);
  if (!s) return send(res, { status: 404, title: 'Parduotuvė nerasta – SKELBORA', index: false, body: '<h1>Parduotuvė nerasta</h1>' });
  const { rows } = await q(`SELECT id, title FROM listings WHERE seller_id=$1 AND status='active' ORDER BY created_at DESC LIMIT 50`, [
    s.user_id,
  ]);
  send(res, {
    title: `${s.name} – SKELBORA`,
    desc: short(s.about),
    path: 'parduotuve/' + s.slug,
    image: s.logo && '/uploads/' + s.logo,
    body: `<h1>${esc(s.name)}</h1><p>${esc(s.city)}</p><p>${esc(s.about)}</p><ul>${rows.map(l => `<li><a href="/skelbimas/${l.id}">${esc(l.title)}</a></li>`).join('')}</ul>`,
  });
});
r.get('/vietinis-pastas', (req, res, next) => {
  const mineOnly =
    ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress) &&
    /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.host ?? '');
  if (!LOCAL || !mineOnly) return next();
  const link = s => esc(s).replace(/http:\/\/localhost:\d+\/[\w\-/?=&#;%.]*/g, m => `<a href="${m}">${m}</a>`);
  res
    .set('Cache-Control', 'no-store')
    .type('html')
    .send(
      `<!DOCTYPE html><html lang="lt"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>Vietiniai laiškai</title><link rel="stylesheet" href="/style.css"><main><div class="w stack narrow"><h1>Vietiniai laiškai</h1><p>Šiame kompiuteryje laiškai niekam nesiunčiami, o rodomi čia. Uždarius programą jie dingsta.</p><p><a href="/">Į SKELBORĄ</a></p>${localMail.map(m => `<section class="buy stack"><div><b>${esc(m.subject)}</b><br><span class="mute small">Kam: ${esc(m.to)}, ${m.at.toLocaleTimeString('lt-LT')}</span></div><p class="pre">${link(m.body)}</p></section>`).join('') || '<p>Laiškų dar nėra. Atnaujinkite puslapį po kelių sekundžių.</p>'}</div></main></html>`,
    );
});
r.get('/kaip-veikia', (req, res) =>
  send(res, {
    title: 'Kaip tai veikia – SKELBORA',
    desc: 'Kaip SKELBOROJE pirkti ir parduoti: pirkėjo apsauga, siuntimas, mokesčiai.',
    path: 'kaip-veikia',
    body: `<h1>Kaip tai veikia</h1>${how(features)
      .map(p => `<h2>${p.title}</h2><ol>${p.steps.map(([t, d]) => `<li><b>${t}</b> ${d}</li>`).join('')}</ol>`)
      .join('')}<p>${howSafe(features)}</p>`,
  }),
);
r.get('/kontaktai', (req, res) =>
  send(res, {
    title: 'Kontaktai ir pagalba – SKELBORA',
    desc: 'Kaip susisiekti su SKELBORA: pagalba dėl užsakymų, pinigų, paskyros ir skelbimų.',
    path: 'kontaktai',
    body: `<h1>Kontaktai ir pagalba</h1>${company ? `<p>${[company.name, company.code && 'įmonės kodas ' + company.code, company.vat && 'PVM kodas ' + company.vat, company.address, company.email].filter(Boolean).map(esc).join(', ')}</p>` : ''}`,
  }),
);
r.get('/taisykles', (req, res) =>
  send(res, {
    title: 'Taisyklės ir privatumas – SKELBORA',
    desc: 'SKELBOROS naudojimosi taisyklės ir privatumo politika: pirkimas, grąžinimas, pinigai, duomenų saugojimas.',
    path: 'taisykles',
    body: `<h1>Taisyklės ir privatumas</h1>${termsHtml(features)}`,
  }),
);
r.get('/pardavejas/:id', (req, res) => send(res, { title: 'Pardavėjas – SKELBORA', index: false })); // žmonių profilių paieškos sistemoms nesiūlome
r.get(
  PRIVATE.flatMap(p => [`/${p}`, `/${p}/:id`]),
  (req, res) => send(res, { index: false }),
);
r.get('/robots.txt', (req, res) =>
  res.type('text').send(STAGING ? 'User-agent: *\nDisallow: /\n' : `User-agent: *\nDisallow: /api/\n\nSitemap: ${origin()}/sitemap.xml\n`),
);
r.get('/sitemap.xml', async (req, res) => {
  const { rows } = await q(
    `SELECT l.id, l.updated_at AS t FROM listings l JOIN users u ON u.id=l.seller_id WHERE l.status='active' AND u.status='active' ORDER BY l.updated_at DESC LIMIT 45000`,
  );
  const shops = (await q(`SELECT s.slug FROM shops s JOIN users u ON u.id=s.user_id WHERE u.status='active' LIMIT 4000`)).rows;
  const urls = [
    '',
    'paieska',
    'kaip-veikia',
    'imones',
    'kontaktai',
    'taisykles',
    ...shops.map(s => 'parduotuve/' + s.slug),
    ...Object.keys(CATEGORIES).flatMap(c => [
      'paieska?category=' + c,
      ...Object.keys(SUBS[c] ?? {}).map(s => `paieska?category=${c}&amp;sub=${s}`),
    ]),
  ]
    .map(p => `<url><loc>${origin()}/${p}</loc></url>`)
    .concat(rows.map(l => `<url><loc>${origin()}/skelbimas/${l.id}</loc><lastmod>${l.t.toISOString()}</lastmod></url>`));
  res
    .type('application/xml')
    .send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.join('')}</urlset>`);
});
export const missing = (req, res) =>
  send(res, { status: 404, title: 'Puslapis nerastas – SKELBORA', index: false, body: '<h1>Puslapis nerastas</h1>' });
export default r;
