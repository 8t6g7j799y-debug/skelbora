// Bandomoji svetainė (APP_ENV=staging): leidžia bandomuosius partnerius, bet uždaryta slaptažodžiu.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
const url = process.env.TEST_DATABASE_URL,
  run = (env, code) =>
    spawnSync(process.execPath, ['--input-type=module', '-e', code], {
      cwd: new URL('..', import.meta.url),
      encoding: 'utf8',
      env: { ...process.env, DATABASE_URL: url, NODE_ENV: 'production', PAYMENTS: 'sandbox', COURIER: 'sandbox', ...env },
    });
const CODE = `const { app } = await import('./src/app.js'), { pool } = await import('./src/db.js'), s = app.listen(0);
await new Promise(r => s.once('listening', r));
const b = 'http://localhost:' + s.address().port, get = (p, h = {}) => fetch(b + p, { headers: h }), k = { authorization: 'Basic ' + Buffer.from('x:slaptas-bandymas').toString('base64') };
const out = [];
for (const [p, h] of [['/'], ['/', { authorization: 'Basic ' + Buffer.from('x:blogas').toString('base64') }], ['/', k], ['/api/health/live']]) { const r = await get(p, h); out.push(r.status); }
out.push((await get('/', k)).headers.get('x-robots-tag'), (await (await get('/robots.txt', k)).text()).includes('Disallow: /\\n'));
const w = await fetch(b + '/api/webhooks/payments', { method: 'POST', body: '{}' }); out.push(w.status);
console.log(JSON.stringify(out)); s.close(); s.closeAllConnections(); await pool.end(); process.exit(0);`;
test('bandomoji svetainė uždaryta, o partnerių pranešimai ir stebėjimas praeina', () => {
  const r = run({ APP_ENV: 'staging', STAGING_PASSWORD: 'slaptas-bandymas' }, CODE);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout.trim().split('\n').pop()), [401, 401, 200, 200, 'noindex, nofollow', true, 400]);
});
test('tikroje svetainėje bandomieji partneriai draudžiami, o bandomoji be slaptažodžio nepasileidžia', () => {
  assert.match(run({ APP_ENV: '' }, CODE).stderr, /bandomasis režimas/);
  assert.match(run({ APP_ENV: 'staging', STAGING_PASSWORD: '' }, CODE).stderr, /STAGING_PASSWORD/);
});
