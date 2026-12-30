import { Router } from 'express';
import QR from 'qrcode';
import { q, tx } from '../db.js';
import { text } from '../../web/js/shared.js';
import { HttpError, bad, auth, sharedLimit, checkPassword, sha } from '../lib.js';
import { seal } from '../secrets.js';
import { newSecret, checkCode, newRecoveryCodes } from '../totp.js';
import { sendLink, useToken, queueMail } from '../mail.js';
const r = Router(),
  slow = sharedLimit('security', 15, 10);
const pass = async req => {
  if (!(await checkPassword(String(req.body.password ?? '').slice(0, 200), req.user.password_hash))) bad('Slaptažodis neteisingas.');
};

r.post('/me/2fa/setup', auth, slow, async (req, res) => {
  await pass(req);
  if (req.user.totp_enabled) throw new HttpError(409, 'Dviejų žingsnių prisijungimas jau įjungtas.');
  const secret = newSecret(),
    uri = `otpauth://totp/SKELBORA:${encodeURIComponent(req.user.email)}?secret=${secret}&issuer=SKELBORA`;
  await q('UPDATE users SET totp_secret=$2, totp_last_step=0 WHERE id=$1 AND NOT totp_enabled', [req.user.id, seal(secret, req.user.id)]);
  res.json({ secret, uri, qr: await QR.toDataURL(uri, { margin: 2, width: 220 }) });
});
r.post('/me/2fa/enable', auth, slow, async (req, res) => {
  const codes = await tx(async c => {
    const {
      rows: [u],
    } = await c.query('SELECT * FROM users WHERE id=$1 FOR NO KEY UPDATE', [req.user.id]);
    if (u.totp_enabled) throw new HttpError(409, 'Jau įjungta.');
    if (!/^\s*\d{3}\s?\d{3}\s*$/.test(String(req.body.code)) || !(await checkCode(c, u, req.body.code)))
      bad('Kodas netinka. Patikrinkite, ar telefono laikas nustatytas automatiškai.');
    await c.query('UPDATE users SET totp_enabled=true WHERE id=$1', [u.id]);
    await c.query('DELETE FROM sessions WHERE user_id=$1 AND token_hash<>$2', [u.id, sha(req.token)]); // kiti įrenginiai turės prisijungti su kodu
    await queueMail(
      c,
      u,
      'Įjungtas dviejų žingsnių prisijungimas',
      `Sveiki, ${u.name},\n\njūsų paskyroje įjungtas dviejų žingsnių prisijungimas. Jei tai ne jūs, nedelsdami pakeiskite slaptažodį.`,
    );
    return newRecoveryCodes(c, u.id);
  });
  res.json({ codes });
});
r.post('/me/2fa/disable', auth, slow, async (req, res) => {
  await pass(req);
  await tx(async c => {
    if (!(await checkCode(c, req.user, req.body.code))) bad('Kodas netinka.');
    await c.query('UPDATE users SET totp_enabled=false, totp_secret=NULL WHERE id=$1', [req.user.id]);
    await c.query('DELETE FROM recovery_codes WHERE user_id=$1', [req.user.id]);
    await queueMail(
      c,
      req.user,
      'Išjungtas dviejų žingsnių prisijungimas',
      `Sveiki, ${req.user.name},\n\njūsų paskyroje išjungtas dviejų žingsnių prisijungimas. Jei tai ne jūs, nedelsdami pakeiskite slaptažodį.`,
    );
  });
  res.json({});
});

r.post('/me/email', auth, slow, async (req, res) => {
  await pass(req);
  const email = text(req.body.email, 'el. paštas', 1, 200).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) bad('Patikrinkite el. pašto adresą.');
  if (email === req.user.email) bad('Tai dabartinis jūsų adresas.');
  await tx(async c => {
    if (!(await sendLink(c, req.user, 'email', email))) throw new HttpError(429, 'Per daug bandymų. Pabandykite po valandos.');
    await queueMail(
      c,
      req.user,
      'Prašoma pakeisti el. paštą',
      `Sveiki, ${req.user.name},\n\njūsų paskyroje paprašyta pakeisti el. paštą. Jei tai ne jūs, nedelsdami pakeiskite slaptažodį.`,
    );
  });
  res.json({});
});
r.post('/auth/email', slow, async (req, res) => {
  try {
    await tx(async c => {
      const t = await useToken(c, req.body.token, 'email');
      if (!t) bad('Nuoroda nebegalioja arba jau panaudota.');
      await c.query('UPDATE users SET email=$2, email_verified_at=now(), email_bad_at=NULL WHERE id=$1', [t.user_id, t.new_email]);
      await c.query('DELETE FROM email_tokens WHERE user_id=$1', [t.user_id]); // senu adresu siųstos nuorodos nebegalioja
    });
  } catch (e) {
    if (e.code === '23505') throw new HttpError(409, 'Šis adresas jau naudojamas kitoje paskyroje.');
    throw e;
  }
  res.json({});
});
export default r;
