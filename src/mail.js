import nodemailer from 'nodemailer';
import { randomBytes, createHash, timingSafeEqual } from 'node:crypto';
import { q, tx } from './db.js';
import { HttpError } from './lib.js';
export const origin = () => (process.env.PUBLIC_ORIGIN || `http://localhost:${process.env.PORT || 4000}`).replace(/\/$/, '');
export const MAX_TRIES = 6;
const line = s =>
  String(s)
    .replace(/[\r\n]+/g, ' ')
    .slice(0, 150);

/** user.id gali nebūti: į pagalbos užklausą atsakoma ir neprisijungusiam. */
export const queueMail = (c, user, subject, body, replyTo = '') =>
  c.query('INSERT INTO email_outbox (user_id, to_email, subject, body, reply_to) VALUES ($1,$2,$3,$4,$5)', [
    user.id ?? null,
    user.email,
    line(subject),
    `${body}\n\nSKELBORA\n${origin()}`,
    replyTo,
  ]);

const KINDS = {
  verify: {
    hours: 48,
    path: 'patvirtinti',
    subject: 'Patvirtinkite el. paštą',
    text: u => `Sveiki, ${u.name},\n\npatvirtinkite savo el. pašto adresą. Nuoroda galioja 48 valandas:`,
    end: 'Jei paskyros nekūrėte, šį laišką ignoruokite.',
  },
  email: {
    hours: 24,
    path: 'pakeisti-pasta',
    subject: 'Patvirtinkite naują el. paštą',
    text: u => `Sveiki, ${u.name},\n\npatvirtinkite, kad šis adresas taps jūsų SKELBORA paskyros el. paštu. Nuoroda galioja 24 valandas:`,
    end: 'Jei to neprašėte, šį laišką ignoruokite.',
  },
  reset: {
    hours: 1,
    path: 'atkurti',
    subject: 'Slaptažodžio atkūrimas',
    text: u => `Sveiki, ${u.name},\n\nnaują slaptažodį nustatysite čia. Nuoroda galioja 1 valandą:`,
    end: 'Jei slaptažodžio atkurti neprašėte, nieko nedarykite: senasis lieka galioti.',
  },
};
/** Išsiunčia vienkartinę nuorodą. Vienai paskyrai – ne daugiau kaip 3 per valandą. */
export async function sendLink(c, user, kind, newEmail = null) {
  await c.query('SELECT 1 FROM users WHERE id=$1 FOR NO KEY UPDATE', [user.id]);
  const {
    rows: [n],
  } = await c.query(`SELECT count(*)::int AS n FROM email_tokens WHERE user_id=$1 AND kind=$2 AND created_at > now() - interval '1 hour'`, [
    user.id,
    kind,
  ]);
  if (n.n >= 3) return false;
  const k = KINDS[kind],
    token = randomBytes(32).toString('base64url');
  await c.query(
    "INSERT INTO email_tokens (token_hash, user_id, kind, expires_at, new_email) VALUES ($1,$2,$3, now() + $4 * interval '1 hour', $5)",
    [createHash('sha256').update(token).digest('hex'), user.id, kind, k.hours, newEmail],
  );
  // Kodas po „#“ nepatenka nei į serverio žurnalus, nei į kitas svetaines.
  await queueMail(
    c,
    newEmail ? { ...user, email: newEmail } : user,
    k.subject,
    `${k.text(user)}\n${origin()}/${k.path}#${token}\n\n${k.end}`,
  );
  return true;
}
/** Panaudoja nuorodą: ji ir kitos tos pačios rūšies nuorodos iškart nustoja galioti. */
export async function useToken(c, token, kind) {
  const {
    rows: [t],
  } = await c.query(`DELETE FROM email_tokens WHERE token_hash=$1 AND kind=$2 AND expires_at > now() RETURNING user_id, new_email`, [
    createHash('sha256')
      .update(String(token ?? ''))
      .digest('hex'),
    kind,
  ]);
  if (!t) return null;
  await c.query('DELETE FROM email_tokens WHERE user_id=$1 AND kind=$2', [t.user_id, kind]);
  return t;
}

let transport;
/** Vietiniame režime laiškai niekur nesiunčiami, juos rodo /vietinis-pastas. */
export const LOCAL = process.env.LOCAL_MODE === '1' && process.env.NODE_ENV !== 'production' && !process.env.SMTP_URL;
export const localMail = [];
async function deliver(m) {
  if (LOCAL) {
    localMail.unshift({ to: m.to_email, subject: m.subject, body: m.body, at: new Date() });
    localMail.length = Math.min(localMail.length, 50);
    return;
  }
  if (!process.env.SMTP_URL) {
    console.log(`\n--- Laiškas (SMTP nenustatytas, todėl tik parodomas) ---\nKam: ${m.to_email}\nTema: ${m.subject}\n\n${m.body}\n---`);
    return;
  }
  transport ??= nodemailer.createTransport(process.env.SMTP_URL, {
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 20000,
  });
  await transport.sendMail({
    from: process.env.MAIL_FROM,
    to: { name: '', address: m.to_email },
    subject: m.subject,
    text: m.body,
    ...(m.reply_to && { replyTo: { name: '', address: m.reply_to } }),
  });
}
/** Išsiunčia vieną laišką iš eilės. Grąžina false, kai siųsti nebėra ko. */
export const sendNext = (send = deliver) =>
  tx(async c => {
    const {
      rows: [m],
    } = await c.query(
      `SELECT * FROM email_outbox WHERE sent_at IS NULL AND next_at <= now() AND attempts < ${MAX_TRIES} ORDER BY id LIMIT 1 FOR UPDATE SKIP LOCKED`,
    );
    if (!m) return false;
    try {
      await send(m);
      await c.query(`UPDATE email_outbox SET sent_at=now(), attempts=attempts+1, body='', last_error='' WHERE id=$1`, [m.id]); // turinio (ir nuorodų) nebesaugome
    } catch (e) {
      console.error(`Laiško ${m.id} išsiųsti nepavyko:`, e.message);
      // Dėžutės nėra arba ji uždaryta: nebekartojame, o naudotojui tai parodome prisijungus.
      if (e.command === 'RCPT TO' && e.responseCode >= 550 && e.responseCode <= 554) {
        await c.query(`UPDATE email_outbox SET attempts=${MAX_TRIES}, last_error=$2 WHERE id=$1`, [
          m.id,
          line('Dėžutė nepriima: ' + e.message),
        ]);
        if (m.user_id) await c.query('UPDATE users SET email_bad_at=now() WHERE id=$1 AND lower(email)=lower($2)', [m.user_id, m.to_email]);
        return true;
      }
      await c.query(
        `UPDATE email_outbox SET attempts=attempts+1, last_error=$2, next_at=now() + power(4, attempts) * interval '1 minute' WHERE id=$1`,
        [m.id, line(e.message)],
      );
    }
    return true;
  });
/**
 * Pašto tiekėjo pranešimas, kad laiškas grįžo arba pažymėtas šlamštu. Suprantami „Postmark“ ir „Brevo“ laukai bei paprastas { event, email }.
 * Tiekėjo nustatymuose nurodykite antraštę „Authorization: Bearer MAIL_WEBHOOK_SECRET“ arba tą patį slaptažodį „Basic“ prisijungimui.
 */
const GONE = ['hardbounce', 'bademailaddress', 'invalidemail', 'bounce', 'permanent'],
  SPAM = ['spamcomplaint', 'spamnotification', 'spam', 'complaint'];
export async function mailWebhook(raw, headers) {
  const secret = process.env.MAIL_WEBHOOK_SECRET ?? '',
    [type, value = ''] = String(headers.authorization ?? '').split(' '),
    given = /^basic$/i.test(type)
      ? Buffer.from(value, 'base64')
          .toString()
          .replace(/^[^:]*:/, '')
      : value,
    hash = s => createHash('sha256').update(s).digest();
  if (secret.length < 16 || !timingSafeEqual(hash(given), hash(secret))) throw new HttpError(403, 'Užklausa atmesta.');
  let list;
  try {
    list = [JSON.parse(raw)].flat().slice(0, 1000);
  } catch {
    throw new HttpError(400, 'Netinkamas turinys.');
  }
  for (const x of list) {
    const email = String(x?.Email ?? x?.email ?? '').toLowerCase(),
      kinds = [x?.Type, x?.RecordType === 'SpamComplaint' ? 'spamcomplaint' : '', x?.event].filter(Boolean).map(v =>
        String(v)
          .toLowerCase()
          .replace(/[^a-z]/g, ''),
      );
    if (!email) continue;
    // Laikini sutrikimai (pilna dėžutė ir pan.) nesiskaito: tiekėjas bando pats.
    if (kinds.some(k => GONE.includes(k)))
      await q('UPDATE users SET email_bad_at=now() WHERE lower(email)=$1 AND email_bad_at IS NULL', [email]);
    // Pažymėjusiam šlamštu pranešimų nebesiunčiame, bet slaptažodžio atkūrimas veikia.
    else if (kinds.some(k => SPAM.includes(k))) await q('UPDATE users SET email_notify=false WHERE lower(email)=$1', [email]);
  }
}
export function startMailer(seconds = LOCAL ? 1 : 5) {
  let busy = false;
  const run = async () => {
    if (busy) return;
    busy = true;
    try {
      while (await sendNext());
    } catch (e) {
      console.error('Laiškų eilė:', e.message);
    } finally {
      busy = false;
    }
  };
  const clean = () =>
    q(
      `WITH a AS (DELETE FROM email_tokens WHERE expires_at < now() - interval '1 day') DELETE FROM email_outbox WHERE created_at < now() - interval '30 days'`,
    ).catch(e => console.error(e.message));
  clean();
  setInterval(clean, 6 * 36e5).unref();
  return setInterval(run, seconds * 1000);
}
