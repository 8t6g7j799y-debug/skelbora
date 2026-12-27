import { app } from './app.js';
import { q, pool } from './db.js';
import { startMailer } from './mail.js';
import { startJobs } from './jobs.js';
if (process.env.NODE_ENV === 'production' && !process.env.PUBLIC_ORIGIN) { console.error('Produkcijoje nustatykite PUBLIC_ORIGIN.'); process.exit(1); }
if (process.env.NODE_ENV === 'production' && !(process.env.SMTP_URL && process.env.MAIL_FROM)) { console.error('Produkcijoje nustatykite SMTP_URL ir MAIL_FROM.'); process.exit(1); }
const port = Number(process.env.PORT) || 4000;
await q('DELETE FROM sessions WHERE expires_at < now()').catch(e => { console.error('Duomenų bazė neparuošta. Paleiskite: npm run migrate\n', e.message); process.exit(1); });
const server = app.listen(port, e => { if (e) throw e; console.log(`SKELBORA veikia: http://localhost:${port}`); });
const mailer = startMailer(), jobs = startJobs();
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { clearInterval(mailer); clearInterval(jobs); server.close(() => pool.end().then(() => process.exit(0))); });
