// Patikrina, ar serveris gali siųsti laiškus. Naudojimas: node scripts/test-mail.js el@pastas.lt
import nodemailer from 'nodemailer';
const to = process.argv[2],
  { SMTP_URL, MAIL_FROM, PUBLIC_ORIGIN } = process.env;
if (!to || !SMTP_URL) {
  console.log('Reikia adreso ir SMTP_URL nustatymo.');
  process.exit(1);
}
const why = e =>
  e.code === 'EAUTH'
    ? 'pašto tiekėjas nepriėmė prisijungimo duomenų. Patikrinkite „Login“ ir SMTP raktą (ne API raktą).'
    : ['ETIMEDOUT', 'ECONNECTION', 'ESOCKET', 'EDNS', 'ENOTFOUND', 'ECONNREFUSED'].includes(e.code)
      ? 'nepavyko pasiekti pašto tiekėjo serverio.'
      : /sender|from|domain|not valid/i.test(e.message)
        ? `tiekėjas neleidžia siųsti iš ${MAIL_FROM}. Pašto tiekėjo puslapyje patvirtinkite savo domeną.`
        : 'tiekėjas laiško nepriėmė.';
try {
  const t = nodemailer.createTransport(SMTP_URL, { connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 20000 });
  await t.sendMail({
    from: MAIL_FROM,
    to: { name: '', address: to },
    subject: 'SKELBORA laiškai veikia',
    text: `Šis laiškas reiškia, kad jūsų svetainė gali siųsti laiškus.\n\n${PUBLIC_ORIGIN}`,
  });
  console.log(`Bandomasis laiškas išsiųstas: ${to}. Jei jo nematote, patikrinkite šlamšto aplanką.`);
} catch (e) {
  console.log(`Laiško išsiųsti nepavyko: ${why(e)}\nTiekėjo atsakymas: ${String(e.message).slice(0, 300)}`);
  process.exit(1);
}
