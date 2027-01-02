/* global document, scrollTo, scrollY, innerWidth, getComputedStyle */
// Tikros naršyklės bandymas: du žmonės vienu metu skelbia, ieško, rašo ir perka.
// MODE=be-mokejimu tikrina pirmą etapą be mokėjimų.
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
  PASS = 'Bandymas-2026',
  OFF = process.env.MODE === 'be-mokejimu'; // pirmas etapas: be mokėjimų ir kurjerio
Object.assign(process.env, {
  DATABASE_URL: url,
  UPLOAD_DIR: path.join(dir, 'up'),
  RATE_LIMIT: 'off',
  NODE_ENV: 'test',
  PUBLIC_ORIGIN: '',
  PAYMENTS: OFF ? '' : 'sandbox',
  COURIER: OFF ? '' : 'sandbox',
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
  // „Safari“ variklis klaida vadina ir gyvą ryšį, nutrauktą pereinant į kitą puslapį.
  const watch = g =>
    g.on('pageerror', e => {
      if (!/api\/live due to access control checks/.test(e.message)) errors.push(`${g.url()}: ${e.message}`);
    });
  const open = async (email, width) => {
    const g = await (await browser.newContext({ viewport: { width, height: 844 }, locale: 'lt-LT' })).newPage();
    g.setDefaultTimeout(15e3);
    watch(g);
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

    await seller.goto(B + 'paieska');
    await seller.click('.find input');
    await seller.waitForSelector('.sug li:has-text("dviratis")');
    await seller.press('.find input', 'Escape');
    await seller.click('.fbox > summary');
    await seller.selectOption('#f-category', 'drabuziai');
    await seller.waitForURL(/category=drabuziai/);
    await seller.waitForSelector('.fbox[open] #f-sub'); // pakeitus kategoriją langas lieka atidarytas
    await seller.fill('[name=max]', '1');
    await seller.waitForSelector('#f-search button.b:has-text("Rodyti (0)")');
    await seller.fill('[name=max]', '');
    await seller.click('#f-search button.b');
    await seller.waitForSelector('.fbox:not([open])');
    await seller.click('.mine-size');
    await seller.waitForURL(/dydziai/);
    await seller.locator('.picks label', { hasText: /^M$/ }).click();
    await seller.locator('.picks label', { hasText: /^S$/ }).click();
    await seller.click('[data-form=sizes] button.b');
    await seller.waitForSelector('main.home');
    await seller.goto(B + 'paieska?category=drabuziai');
    await seller.click('.mine-size');
    await seller.waitForURL(/mysize=1/);
    step('paskutinės paieškos, filtrų langas telefone, mano dydžiai');

    await seller.goto(B + 'ikelti');
    await seller.setInputFiles('#file', { name: 'foto.jpg', mimeType: 'image/jpeg', buffer: photo });
    await seller.waitForSelector('#pics img');
    await seller.setInputFiles('#file', { name: 'foto2.jpg', mimeType: 'image/jpeg', buffer: photo });
    await seller.waitForSelector('#pics > div:nth-of-type(2)');
    const firstPic = await seller.getAttribute('#pics > div:nth-of-type(1) img', 'src');
    await seller.click('#pics [data-act=move][data-k="0"][data-by="1"]');
    assert.equal(await seller.getAttribute('#pics > div:nth-of-type(2) img', 'src'), firstPic, 'nuotraukų tvarka');
    await seller.click('#pics [data-act=edit-photo]');
    await seller.waitForSelector('.editor canvas');
    const shape = () =>
        seller.evaluate(() => document.querySelector('.editor canvas').width / document.querySelector('.editor canvas').height),
      before = await shape();
    await seller.click('.editor [data-turn]');
    assert.ok(Math.abs((await shape()) * before - 1) < 0.02, 'pasukus kraštinės susikeičia');
    await seller.click('.editor .picks label:has-text("Kvadratas")');
    assert.ok(Math.abs((await shape()) - 1) < 0.01);
    await seller.click('.editor .go .b');
    await seller.waitForSelector('.editor', { state: 'detached' });
    await until(seller, () => {
      const i = document.querySelector('#pics img');
      return i.naturalWidth > 0 && i.naturalWidth === i.naturalHeight;
    });
    step('nuotrauka pasukta ir apkirpta');
    await seller.fill('[name=title]', 'Naršyklės bandymo lentyna');
    await seller.selectOption('#f-category', 'namai');
    await seller.selectOption('select[name=sub]', { index: 1 });
    await seller.fill('#f-description', 'Lentyna bandymui, geros būklės.');
    await seller.fill('[name=city]', 'Kaunas');
    await seller.fill('[name=price]', '15');
    await seller.waitForSelector('#draft-state:has-text("Juodraštis išsaugotas")');
    await seller.waitForURL(/juodrastis=/);
    const undone = seller.url();
    await seller.goto(B + 'ikelti');
    await seller.click('main a:has-text("Tęsti")');
    await seller.waitForURL(undone);
    await seller.reload();
    await seller.waitForSelector('#pics > div:nth-of-type(2)');
    assert.equal(await seller.inputValue('[name=title]'), 'Naršyklės bandymo lentyna');
    assert.equal(await seller.inputValue('[name=price]'), '15');
    assert.ok(await seller.inputValue('select[name=sub]'), 'pogrupis');
    step('juodraštis išsaugotas ir tęsiamas');
    await seller.click('[data-act=preview]');
    await seller.waitForSelector('dialog.peek h1:has-text("Naršyklės bandymo lentyna")');
    await seller.click('dialog.peek [data-act=buy]');
    assert.equal(await seller.locator('dialog[open]').count(), 1, 'peržiūroje mygtukai neveikia');
    await seller.click('dialog.peek [data-close]');
    await seller.waitForSelector('dialog.peek', { state: 'detached' });
    step('peržiūra prieš paskelbiant');
    await seller.click('[data-form=listing] button.b:not([type=button])');
    await seller.waitForURL(/skelbimas\//);
    const item = seller.url();
    await until(seller, () => document.querySelector('.gal img')?.naturalWidth > 0);
    const sizes = await seller.evaluate(() => [...document.querySelectorAll('.gal img')].map(i => [i.naturalWidth, i.naturalHeight]));
    assert.equal(sizes[0][0], sizes[0][1], 'pirma apkirpta kvadratu: ' + sizes);
    assert.ok(sizes[1][1] > sizes[1][0], 'nekeista nuotrauka turi likti stačia: ' + sizes);
    step('skelbimas su nuotrauka');

    await seller.goto(B + 'daug');
    await seller.setInputFiles(
      '#bulk-file',
      [1, 2, 3].map(i => ({ name: `d${i}.jpg`, mimeType: 'image/jpeg', buffer: photo })),
    );
    await seller.waitForSelector('.bitem');
    await seller.click('#bulk-one:visible', { timeout: 1000 }).catch(() => {}); // laikas vienodas, tad dažniausiai jau atskirta
    await seller.waitForSelector('.bitem:nth-of-type(3)');
    await seller.fill('.bitem:nth-of-type(1) [data-b=title]', 'Vaikiška striukė');
    await seller.click('.bitem:nth-of-type(2) [data-act=bulk-join]');
    assert.equal(await seller.locator('.bitem').count(), 2);
    assert.equal(await seller.inputValue('.bitem:nth-of-type(1) [data-b=title]'), 'Vaikiška striukė');
    await seller.click('.bitem:nth-of-type(1) [data-act=bulk-split]');
    await seller.click('.bitem:nth-of-type(2) [data-act=bulk-join]');
    await seller.fill('.bitem:nth-of-type(2) [data-b=title]', 'Senas radijas');
    await seller.fill('.bitem:nth-of-type(2) [data-b=price]', '20');
    await seller.click('#bulk-go');
    await seller.waitForURL(/juodrasciai/);
    await until(seller, () => document.querySelectorAll('.li.mine').length === 2);
    await seller.click('a:has-text("Pradėti")');
    await seller.waitForURL(/eile=1/);
    await seller.waitForSelector('#pics > div:nth-of-type(2)');
    assert.equal(await seller.inputValue('[name=title]'), 'Vaikiška striukė');
    assert.ok(await seller.inputValue('[name=category]'), 'kategorija pagal pavadinimą');
    await seller.fill('#f-description', 'Šilta žieminė striukė, dėvėta.');
    await seller.fill('[name=city]', 'Kaunas');
    await seller.fill('[name=price]', '9');
    for (const sel of await seller.locator('#dyn select[required]').all())
      if (!(await sel.inputValue())) await sel.selectOption({ index: 1 });
    await seller.click('[data-form=listing] button.b:not([type=button])');
    await until(seller, () => document.querySelector('[name=title]')?.value === 'Senas radijas');
    await seller.click('[data-act=draft-rm]');
    await seller.locator('dialog[open] .go .b').first().click();
    await seller.waitForSelector('main :text("Juodraščių nėra")');
    step('keli daiktai iš karto, juodraščių eilė');

    await seller.goto(B + 'mano');
    await seller.click('[data-act=pick]');
    await seller.click('[data-act=pick-all]');
    await seller.click('[data-act=pick-all]'); // visi ir nė vieno
    await until(seller, () => document.getElementById('pick-n').textContent === 'Pasirinkta: 0');
    await seller.locator('.pick').nth(0).check();
    await seller.locator('.pick').nth(2).check();
    await until(seller, () => document.getElementById('pick-n').textContent === 'Pasirinkta: 2');
    await seller.click('[data-do=price]');
    await seller.fill('dialog[open] [name=percent]', '20');
    await seller.click('dialog[open] .go .b');
    await until(seller, () => document.querySelector('#results')?.textContent.includes('7,20'));
    await seller.goto(B + 'paieska?city=Gargždai&km=25&sort=near');
    await seller.waitForSelector('main form.filters', { state: 'attached' }).catch(async e => {
      throw new Error(`${e.message}\n${seller.url()}\n${await seller.innerText('body')}`);
    });
    await seller.goto(B + 'paieska?city=Garliava&km=25');
    await seller.waitForSelector('.card :text("Kaunas, 9 km")');
    step('keli skelbimai iš karto, atstumas');

    await buyer.goto(item);
    await buyer.click('main [data-act=fav] >> nth=0');
    await buyer.waitForTimeout(400);
    await seller.goto(item);
    await seller.click('[data-act=promo]');
    await seller.click('dialog[open] [data-sum] >> nth=2');
    await seller.click('dialog[open] .go .b');
    await seller.waitForSelector('main :text("Įsiminusiems kainą siūlėte")');
    await buyer.goto(item);
    await buyer.waitForSelector('main :text("Pardavėjas siūlo")');
    await buyer.click('main [data-act=of][data-action=decline]');
    await buyer.waitForSelector('main [data-act=of]', { state: 'detached' });
    await seller.goto(B + 'statistika');
    await seller.waitForSelector('h2:has-text("Ką verta pataisyti")');
    step('pasiūlymas įsiminusiems, patarimai');

    await buyer.goto(item);
    await buyer.click('main [data-act=write]');
    await buyer.fill('dialog textarea', 'Ar dar turite?');
    await buyer.locator('dialog[open] .go .b').first().click();
    await buyer.waitForSelector('#chat');
    await seller.goto(B + 'zinutes');
    await seller.click('.list .li');
    await seller.waitForSelector('.msg:has-text("Ar dar turite?")');
    await seller.click('#quick .chip:has-text("Taip, dar turiu")');
    await seller.click('.send button.b:not([type=button])');
    await buyer.waitForSelector('.msg:has-text("Taip, dar turiu")');
    step('gyvas pokalbis');

    const talk = seller.url();
    await seller.goto(B + 'zinutes');
    await seller.waitForSelector('main .list .li');
    const chats = await seller.locator('main .list .li').count();
    await seller.goto(talk);
    await seller.click('[data-act=archive]');
    await until(seller, () => document.location.pathname === '/zinutes' && !!document.querySelector('.chatfind'));
    await seller.click('.chips a:has-text("Archyvas")');
    await until(seller, () => document.querySelectorAll('main .list .li').length === 1);
    await seller.click('main .list .li');
    await seller.click('[data-act=archive]:has-text("Grąžinti")');
    await seller.waitForSelector('[data-act=archive]:has-text("Archyvuoti")');
    await seller.goto(B + 'zinutes');
    await seller.waitForSelector('.chatfind');
    assert.equal(await seller.locator('main .list .li').count(), chats);
    await seller.fill('.chatfind input', 'nėratokiožodžio');
    await seller.press('.chatfind input', 'Enter');
    await seller.waitForSelector('main :text("rasta pokalbių: 0")');
    step('pokalbių archyvas ir paieška');

    await buyer.goto(item);
    await buyer.click('.who');
    await buyer.click('[data-act=follow]');
    await buyer.waitForSelector('[data-act=follow]:has-text("Nebesekti")');
    await buyer.goto(B + 'sekami');
    await buyer.waitForSelector('.people a');
    await buyer.waitForSelector('#results .card');
    step('pardavėjo profilis ir sekimas');

    if (OFF) {
      await buyer.goto(item);
      await buyer.locator('main [data-act=buy]:visible', { hasText: 'Siųsti pirkimo užklausą' }).click();
      await buyer.locator('dialog[open] .go .b').first().click();
      await buyer.waitForURL(/uzsakymas\//);
      await seller.goto(buyer.url());
      await seller.locator('main button', { hasText: 'Priimti' }).click();
      await buyer.waitForSelector('main a[href^="tel:+370"]');
      await buyer.locator('main button', { hasText: 'Patvirtinti, kad gavau' }).click();
      await buyer.locator('dialog[open] .go .b').first().click();
      await buyer.waitForSelector('main :text("Užbaigta")');
      step('užklausa, telefonai, gauta – be mokėjimų');
      for (const p of ['', 'kaip-veikia', 'taisykles', 'kontaktai', 'paskyra', new URL(item).pathname.slice(1)]) {
        await buyer.goto(B + p);
        await buyer.waitForSelector('main h1', { state: 'attached' });
        const text = await buyer.locator('main').innerText();
        assert.doesNotMatch(text, /Stripe|su apsauga|Mano pinigai|undefined|NaN/, '/' + p);
      }
      step('tekstai nežada mokėjimų');
      assert.deepEqual(errors, []);
      return;
    }
    await buyer.goto(item);
    await buyer.locator('[data-act=buy]:visible').first().click();
    await buyer.locator('dialog[open] .go .b').first().click();
    await buyer.waitForURL(/uzsakymas\//);
    await seller.goto(buyer.url());
    await seller.locator('main button', { hasText: 'Priimti' }).click();
    await buyer.waitForSelector('main :text("Priimtas")');
    step('pirkimas ir patvirtinimas matomas iškart');

    // Naujas žmogus: registracija ir nuoroda iš laiško.
    const fresh = await (await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'lt-LT' })).newPage();
    fresh.setDefaultTimeout(15e3);
    watch(fresh);
    await fresh.goto(B + 'registracija');
    await fresh.fill('[name=name]', 'Ona');
    await fresh.fill('[name=email]', 'ona@demo.lt');
    await fresh.fill('[name=password]', PASS);
    for (const c of await fresh.locator('[data-form=register] > label.ck input').all()) await c.check();
    await fresh.click('[data-form=register] button.b:not([type=button])');
    let mail;
    for (let i = 0; i < 100 && !mail; i++) {
      await fresh.waitForTimeout(100);
      mail = (await q("SELECT body FROM email_outbox WHERE to_email='ona@demo.lt' ORDER BY id LIMIT 1")).rows[0]?.body;
    }
    assert.ok(mail, 'registracijos laiškas neparuoštas: ' + (await fresh.locator('main').innerText()).slice(-300));
    await fresh.goto(B + mail.match(/patvirtinti#\S+/)[0]);
    await fresh.click('[data-form=verify] button');
    for (let i = 0; i < 50 && !(await q("SELECT 1 FROM users WHERE email='ona@demo.lt' AND email_verified_at IS NOT NULL")).rowCount; i++)
      await fresh.waitForTimeout(100);
    assert.equal((await q("SELECT 1 FROM users WHERE email='ona@demo.lt' AND email_verified_at IS NOT NULL")).rowCount, 1);
    step('registracija ir el. pašto patvirtinimas');

    // Pirkimas su apsauga: mokėjimas, siunta, problema, grąžinimas.
    const press = async (g, text) => g.locator('main button', { hasText: text }).first().click(),
      agree = g => g.locator('dialog[open] .go .b').first().click(),
      see = (g, text) => g.waitForSelector(`main :text("${text}")`),
      buy = async title => {
        await buyer.goto(B + 'paieska?q=' + encodeURIComponent(title));
        await buyer.click('#results .card a');
        await buyer.locator('[data-act=buy]:visible').first().click();
        await buyer.locator('dialog[open] label', { hasText: 'Paštomatas' }).first().click();
        await buyer.locator('dialog[open] select[name=lockerId]').selectOption({ index: 1 });
        await buyer.fill('dialog[open] [name=phone]', '+37061234567');
        await agree(buyer);
        await buyer.waitForURL(/mokejimas\//);
        await buyer.click('[data-act=sim-pay][data-ok]');
        await buyer.waitForURL(/uzsakymas\//);
        await seller.goto(buyer.url());
        await press(seller, 'Sukurti siuntą');
        await press(seller, 'Pažymėti išsiųstu');
        await see(seller, 'Išsiųsta');
        await buyer.reload();
        while (await buyer.locator('main button', { hasText: 'kitas siuntos etapas' }).count()) {
          await press(buyer, 'kitas siuntos etapas');
          await buyer.waitForTimeout(400);
        }
      };
    const price = 'Naršyklės bandymo dviejų dalių lentyna';
    for (const t of [price, price + ' II'])
      await q(
        `INSERT INTO listings (seller_id,category,sub,title,description,price_cents,condition,city,delivery,status,expires_at)
         SELECT seller_id,category,sub,$1,description,2000,condition,city,'{locker}','active',now()+interval '30 days' FROM listings WHERE title='Naršyklės bandymo lentyna' LIMIT 1`,
        [t],
      );
    await buy(price + ' II');
    await press(buyer, 'Viskas gerai');
    await agree(buyer);
    await see(buyer, 'Užbaigta');
    await buyer.locator('.rate label').nth(4).click();
    await buyer.fill('[data-form=review] textarea', 'Puiki lentyna.');
    await buyer.setInputFiles('#rev-file', { name: 'a.jpg', mimeType: 'image/jpeg', buffer: photo });
    await buyer.click('[data-form=review] button.b:not([type=button])');
    await buyer.waitForSelector('.revpics a img');
    step('apmokėta, atsiimta, patvirtinta, atsiliepimas su nuotrauka');
    await buy(price);
    await press(buyer, 'Turiu problemą');
    await buyer.fill('dialog[open] [name=reason]', 'Lentyna sulūžusi per vidurį.');
    await agree(buyer);
    await seller.reload();
    await press(seller, 'Prašyti grąžinti prekę');
    await seller.locator('dialog[open] select').selectOption({ index: 1 });
    await agree(seller);
    await seller.waitForSelector('dialog[open]', { state: 'detached' });
    await buyer.reload();
    await press(buyer, 'Sukurti grąžinimo siuntą');
    await agree(buyer);
    await press(buyer, 'Išsiunčiau');
    await buyer.waitForTimeout(500);
    while (await buyer.locator('main button', { hasText: 'kitas grąžinimo etapas' }).count()) {
      await press(buyer, 'kitas grąžinimo etapas');
      await buyer.waitForTimeout(400);
    }
    await seller.reload();
    await press(seller, 'Gavau atgal, grąžinti pinigus');
    await agree(seller);
    await seller.waitForTimeout(600);
    const last = (
      await q(
        'SELECT status, (SELECT status FROM payments p WHERE p.order_id=o.id LIMIT 1) AS pay FROM orders o ORDER BY created_at DESC LIMIT 1',
      )
    ).rows[0];
    assert.match(last.pay, /^refund/, JSON.stringify(last)); // pervedimą užbaigia foninis darbas
    step('problema, grąžinimas, pinigai grąžinti');

    const admin = await open('admin@demo.lt', 1280);
    for (const p of ['admin', 'admin/augimas', 'admin/pinigai', 'admin/naudotojai', 'balansas', 'sauga', 'statistika']) {
      await admin.goto(B + p);
      await admin.waitForSelector('main h1');
    }
    step('administravimas');

    await seller.goto(item);
    await seller.waitForSelector('.item .desc');
    for (const y of [0, 400, 800]) {
      await seller.evaluate(v => scrollTo(0, v), y);
      await seller.waitForTimeout(150);
      const clash = await seller.evaluate(() => {
        const r = s => document.querySelector(s).getBoundingClientRect(),
          [a, b, c] = [r('.item .info'), r('.item .desc'), r('.item .seller')];
        return a.bottom > b.top + 1 || b.bottom > c.top + 1;
      });
      assert.ok(!clash, `telefone skelbimo dalys uždengia viena kitą, paslinkus ${y}px`);
    }
    await seller.locator('footer a', { hasText: 'Taisyklės' }).click(); // apatinis meniu neturi jos uždengti
    await seller.waitForURL(/taisykles/);
    step('skelbimo puslapis telefone slenka be persidengimo');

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
