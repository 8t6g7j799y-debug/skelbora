import express from 'express';
import { fileURLToPath } from 'node:url';
import { q } from './db.js';
import { loadUser, HttpError } from './lib.js';
import { Invalid } from '../web/js/shared.js';
import { UPLOAD_DIR } from './files.js';
import { STAGING } from './company.js';
import { mailWebhook } from './mail.js';
import { countFailure } from './checks.js';
import { sha } from './lib.js';
import account from './routes/account.js';
import listings from './routes/listings.js';
import liveRoutes from './routes/live.js';
import messages from './routes/messages.js';
import orders from './routes/orders.js';
import security from './routes/security.js';
import extras from './routes/extras.js';
import deals from './routes/deals.js';
import { paymentWebhook, courierWebhook } from './payments.js';
import offers from './routes/offers.js';
import shops from './routes/shops.js';
import seller from './routes/seller.js';
import drafts from './routes/drafts.js';
import admin from './routes/admin.js';
import pages, { missing } from './pages.js';

export const app = express();
app.disable('x-powered-by');
app.set('trust proxy', Number(process.env.TRUST_PROXY) || 0);
app.use((req, res, next) => {
  res.set({
    'Content-Security-Policy':
      "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'same-origin',
    'X-Frame-Options': 'DENY',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  });
  if (process.env.NODE_ENV === 'production') res.set('Strict-Transport-Security', 'max-age=31536000');
  next();
});
// Bandomoji svetainė: slaptažodis visiems puslapiams, išskyrus partnerių pranešimus ir stebėjimą. Paieškos sistemoms ji nerodoma.
if (STAGING) {
  const pass = process.env.STAGING_PASSWORD ?? '';
  if (pass.length < 8) throw new Error('APP_ENV=staging: nustatykite STAGING_PASSWORD (bent 8 simboliai).');
  app.use((req, res, next) => {
    res.set('X-Robots-Tag', 'noindex, nofollow');
    if (/^\/api\/(webhooks|health)\//.test(req.path)) return next();
    const [, b = ''] = /^Basic (.+)$/.exec(req.get('authorization') ?? '') ?? [],
      given = Buffer.from(b, 'base64').toString().split(':').slice(1).join(':');
    if (sha(given) === sha(pass)) return next();
    res
      .set('WWW-Authenticate', 'Basic realm="SKELBORA bandymas", charset="UTF-8"')
      .status(401)
      .type('text')
      .send('Bandomoji svetainė. Reikia slaptažodžio.');
  });
}
app.use('/uploads', express.static(UPLOAD_DIR, { index: false, maxAge: '30d', immutable: true, fallthrough: false }));

// PostgreSQL tekste nulinio simbolio nepriima, o normaliam naudotojui jo niekada nereikia.
const noNul = (req, res, next) =>
  next(
    /%00/.test(req.url) ||
      (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body) && JSON.stringify(req.body).includes('\\u0000'))
      ? new HttpError(400, 'Neteisinga užklausa.')
      : undefined,
  );
app.use(noNul);
const api = express.Router();
// Partnerių pranešimai: vietoj prisijungimo tikrinamas parašas, todėl reikia nepakeisto turinio.
for (const [p, fn] of [
  ['payments', paymentWebhook],
  ['courier', courierWebhook],
  ['mail', mailWebhook],
])
  api.post('/webhooks/' + p, express.raw({ type: () => true, limit: '500kb' }), async (req, res) => {
    await fn(Buffer.isBuffer(req.body) ? req.body.toString('utf8') : '', req.headers);
    res.json({});
  });
api.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  if (!['GET', 'HEAD'].includes(req.method)) {
    // CSRF: šios antraštės kita svetainė be CORS leidimo atsiųsti negali.
    if (req.get('x-skelbora') !== '1') return next(new HttpError(403, 'Užklausa atmesta.'));
    const origin = req.get('origin');
    if (process.env.PUBLIC_ORIGIN && origin && origin !== process.env.PUBLIC_ORIGIN) return next(new HttpError(403, 'Užklausa atmesta.'));
  }
  next();
});
api.get('/health/live', (req, res) => res.json({ ok: true }));
api.get('/health/ready', async (req, res) => {
  await q('SELECT 1');
  res.json({ ok: true });
});
api.post('/listings/import', express.json({ limit: '1mb' })); // lentelė būna didesnė už kitas užklausas
api.use(
  express.json({ limit: '50kb' }),
  (req, res, next) => {
    req.body ??= {};
    next();
  },
  noNul,
  loadUser,
);
api.use(account, listings, messages, liveRoutes, orders, security, extras, deals, offers, shops, seller, drafts, admin);
api.use((req, res, next) => next(new HttpError(404, 'Nerasta.')));
app.use('/api', api);
app.use(pages);
app.use(express.static(fileURLToPath(new URL('../web/', import.meta.url)), { index: false }));
app.get('/*path', missing);

app.use((err, req, res, next) => {
  let status = err instanceof Invalid ? 400 : err.status || 500,
    message = err.message;
  if (err.type === 'entity.too.large') message = 'Failas per didelis.';
  else if (err.type?.startsWith('entity.')) message = 'Neteisinga užklausa.';
  else if (status >= 500) {
    countFailure();
    console.error(req.method, req.path, err);
    message = 'Serverio klaida. Pabandykite dar kartą.';
  } else if (!(err instanceof HttpError) && !(err instanceof Invalid)) message = status === 404 ? 'Nerasta.' : 'Neteisinga užklausa.';
  if (res.headersSent) return next(err);
  res.status(status).json({ error: message });
});
