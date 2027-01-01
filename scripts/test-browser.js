/* global document, scrollTo, scrollY, innerWidth, getComputedStyle */
// Tikros naršyklės bandymas: du žmonės vienu metu skelbia, ieško, rašo ir perka.
// Naudojimas: TEST_DATABASE_URL=… node scripts/test-browser.js [chromium firefox webkit]
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import playwright from 'playwright';
import sharp from 'sharp';
const url = process.env.TEST_DATABASE_URL;
if (!url || !new URL(url).pathname.includes('test')) throw new Error('Reikia TEST_DATABASE_URL su „test“ pavadinime.');
const dir = mkdtempSync(path.join(tmpdir(), 'skelbora-')),
  PASS = 'Bandymas-2026';
Object.assign(process.env, {
  DATABASE_URL: url,
  UPLOAD_DIR: path.join(dir, 'up'),
  RATE_LIMIT: 'off',
  NODE_ENV: 'test',
  PUBLIC_ORIGIN: '',
  PAYMENTS: 'sandbox',
  COURIER: 'sandbox',
  SEED_PASSWORD: PASS,
});
const { q, pool } = await import('../src/db.js'),
  { migrate } = await import('../src/migrate.js'),
  { app } = await import('../src/app.js'),
  { TERMS_VERSION } = await import('../web/js/shared.js'),
  { stopLive } = await import('../src/live.js');
// Stačia, pasukta telefono nuotrauka: kairėje raudona, dešinėje mėlyna.
const photo = await sharp({ create: { width: 600, height: 1200, channels: 3, background: '#d22' } })
  .composite([{ input: { create: { width: 300, height: 1200, channels: 3, background: '#22d' } }, left: 300, top: 0 }])
  .jpeg()
  .toBuffer()
  .then(b => sharp(b).rotate(270).jpeg().withMetadata({ orientation: 6 }).toBuffer());

const server = app.listen(0);
await new Promise(r => server.once('listening', r));
const B = `http://localhost:${server.address().port}/`;

/** waitForFunction čia netinka: svetainės saugumo taisyklės draudžia eval. */
async function until(g, fn) {
  for (let i = 0; i < 50; i++) {
    if (await g.evaluate(fn)) return;
    await g.waitForTimeout(100);
  }
  throw new Error('Nesulaukta: ' + fn);
}
async function run(kind) {
  await q('DROP SCHEMA public CASCADE');
  await q('CREATE SCHEMA public');
  await migrate(() => {});
  const { seed } = await import('../src/seed.js');
  await seed(PASS);
  await q('UPDATE users SET terms_version=$1', [TERMS_VERSION]);
  const opts = process.env.CHROMIUM && kind === 'chromium' ? { executablePath: process.env.CHROMIUM } : {},
    browser = await playwright[kind].launch(opts),
    errors = [],
    step = t => console.log(`  ${kind}: ${t}`);
  const open = async (email, width) => {
    const g = await (await browser.newContext({ viewport: { width, height: 844 }, locale: 'lt-LT' })).newPage();
    g.setDefaultTimeout(15e3);
    g.on('pageerror', e => errors.push(`${g.url()}: ${e.message}`));
    await g.goto(B + 'prisijungti');
    await g.fill('[name=email]', email);
    await g.fill('[name=password]', PASS);
    await g.click('[data-form=login] button.b:not([type=button])');
    await g.waitForSelector('main.home');
    return g;
  };
  try {
    const seller = await open('jonas@demo.lt', 390),
      buyer = await open('ruta@demo.lt', 1280);
    step('prisijungė du žmonės');

    await buyer.fill('.find input', 'dvira');
    await buyer.waitForSelector('.sug li');
    await buyer.press('.find input', 'Enter');
    await buyer.waitForURL(/paieska\?q=dvira/);
    await buyer.waitForSelector('#results .card');
    await seller.fill('.find input', 'dviratis');
    await seller.click('.go-find');
    await seller.waitForURL(/paieska\?q=dviratis/);
    await buyer.selectOption('#f-condition', 'good');
    await buyer.click('.filters .b');
    await buyer.waitForURL(/q=dvira.*condition=good/);
    step('paieška viršuje ir filtrai');

    await buyer.click('.allcats summary');
    await buyer.click('.allcats a[data-go="paieska?category=sodas"]');
    await buyer.waitForURL(/category=sodas/);
    step('kategorijų meniu');

    await seller.goto(B + 'ikelti');
    await seller.setInputFiles('#file', { name: 'foto.jpg', mimeType: 'image/jpeg', buffer: photo });
    await seller.waitForSelector('#pics img');
    await seller.fill('[name=title]', 'Naršyklės bandymo lentyna');
    await seller.selectOption('#f-category', 'namai');
    await seller.selectOption('select[name=sub]', { index: 1 });
    await seller.fill('#f-description', 'Lentyna bandymui, geros būklės.');
    await seller.fill('[name=city]', 'Kaunas');
    await seller.fill('[name=price]', '15');
    await seller.click('[data-form=listing] button.b:not([type=button])');
    await seller.waitForURL(/skelbimas\//);
    const item = seller.url();
    await until(seller, () => document.querySelector('.gal img')?.naturalWidth > 0);
    const size = await seller.evaluate(() => [
      document.querySelector('.gal img').naturalWidth,
      document.querySelector('.gal img').naturalHeight,
    ]);
    assert.ok(size[1] > size[0], 'pasukta nuotrauka turi likti stačia: ' + size);
    step('skelbimas su nuotrauka');

    await buyer.goto(item);
    await buyer.click('main [data-act=write]');
    await buyer.fill('dialog textarea', 'Ar dar turite?');
    await buyer.locator('dialog[open] .go .b').first().click();
    await buyer.waitForSelector('#chat');
    await seller.goto(B + 'zinutes');
    await seller.click('.list .li');
    await seller.waitForSelector('.msg:has-text("Ar dar turite?")');
    await seller.fill('.send textarea', 'Taip, turiu.');
    await seller.click('.send button.b:not([type=button])');
    await buyer.waitForSelector('.msg:has-text("Taip, turiu.")');
    step('gyvas pokalbis');

    await buyer.goto(item);
    await buyer.locator('[data-act=buy]:visible').first().click();
    await buyer.locator('dialog[open] .go .b').first().click();
    await buyer.waitForURL(/uzsakymas\//);
    await seller.goto(buyer.url());
    await seller.locator('main button', { hasText: 'Priimti' }).click();
    await buyer.waitForSelector('main :text("Priimtas")');
    step('pirkimas ir patvirtinimas matomas iškart');

    await seller.goto(B + 'paieska');
    await seller.waitForSelector('#results .card');
    await seller.evaluate(() => scrollTo(0, 700));
    await seller.waitForTimeout(300);
    await seller.locator('#results .card a').nth(5).click();
    await seller.waitForSelector('.item');
    await seller.goBack();
    await seller.waitForSelector('#results .card');
    await until(seller, () => scrollY > 600);
    step('grįžus lieka ta pati vieta');

    for (const width of [320, 390, 768, 1024, 1440]) {
      await buyer.setViewportSize({ width, height: 800 });
      for (const p of ['', 'paieska?category=drabuziai', new URL(item).pathname.slice(1), 'ikelti', 'paskyra', 'zinutes']) {
        await buyer.goto(B + p);
        await buyer.waitForSelector('main h1', { state: 'attached' });
        const over = await buyer.evaluate(() => document.documentElement.scrollWidth - innerWidth),
          bg = await buyer.evaluate(() => getComputedStyle(document.body).backgroundColor);
        assert.ok(over <= 0, `/${p} ${width}px netelpa ${over}px`);
        assert.equal(bg, 'rgb(255, 255, 255)', 'fono spalva');
      }
    }
    step('telpa nuo 320 iki 1440 px');
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
}
try {
  const kinds = process.argv.slice(2);
  for (const k of kinds.length ? kinds : ['chromium']) await run(k);
  console.log('Naršyklėse viskas veikia.');
} finally {
  stopLive();
  server.close();
  server.closeAllConnections();
  await pool.end();
  rmSync(dir, { recursive: true, force: true });
}
