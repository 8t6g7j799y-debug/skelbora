import { app } from './app.js';
import { q, pool } from './db.js';
import { startMailer } from './mail.js';
import { sealOld } from './secrets.js';
import { companyGaps } from './company.js';
import { stopLive } from './live.js';
import { startPusher } from './push.js';
import { startJobs } from './jobs.js';
if (process.env.NODE_ENV === 'production' && !process.env.PUBLIC_ORIGIN) {
  console.error('Produkcijoje nustatykite PUBLIC_ORIGIN.');
  process.exit(1);
}
if (process.env.NODE_ENV === 'production' && !(process.env.SMTP_URL && process.env.MAIL_FROM)) {
  console.error('Produkcijoje nustatykite SMTP_URL ir MAIL_FROM.');
  process.exit(1);
}
if (process.env.NODE_ENV === 'production' && !process.env.SECRET_KEY) {
  console.error(
    'Produkcijoje nustatykite SECRET_KEY, pvz. iš „openssl rand -hex 32“. Pasilikite kopiją atskirai nuo duomenų bazės kopijų.',
  );
  process.exit(1);
}
if (process.env.NODE_ENV === 'production' && companyGaps().length)
  console.warn('Prieš viešą paleidimą .env faile užpildykite:', companyGaps().join(', '));
const port = Number(process.env.PORT) || 4000;
await q('DELETE FROM sessions WHERE expires_at < now()').catch(e => {
  console.error('Duomenų bazė neparuošta. Paleiskite: npm run migrate\n', e.message);
  process.exit(1);
});
const server = app.listen(port, process.env.HOST || undefined, e => {
  if (e) throw e;
  console.log(`SKELBORA veikia: http://localhost:${port}`);
});
await sealOld().catch(e => console.error('Raktų šifravimas:', e.message));
const mailer = startMailer(),
  pusher = startPusher(),
  jobs = startJobs();
let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  clearInterval(mailer);
  clearInterval(pusher);
  await stopLive();
  clearInterval(jobs);
  server.close();
  server.closeAllConnections();
  setTimeout(() => process.exit(0), 8000).unref();
  await pool.end().catch(() => {});
  await globalThis.SKELBORA_STOP?.();
  process.exit(0);
}
for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK']) process.on(s, stop);
