// Paleidžia visą SKELBORĄ šiame kompiuteryje: įtaisytą PostgreSQL, serverį ir naršyklę. Docker nereikia.
import { existsSync } from 'node:fs';
import { readFile, writeFile, mkdir, cp, readdir, rm, rename } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
import net from 'node:net';
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
// Duomenys laikomi naudotojo aplanke, atskirai nuo programos: atnaujinus ar ištrynus programą jie lieka.
const DATA = path.resolve(process.env.SKELBORA_DATA || path.join(homedir(), 'SKELBORA-duomenys')),
  DB = path.join(DATA, 'baze'),
  UP = path.join(DATA, 'nuotraukos'),
  CONF = path.join(DATA, 'nustatymai.json');
const say = m => console.log(m),
  stamp = () => new Date().toLocaleString('sv').replace(/[: ]/g, '-');
const free = port =>
  new Promise(ok => {
    const s = net
      .createServer()
      .once('error', () => ok(false))
      .once('listening', () => s.close(() => ok(true)))
      .listen(port, '127.0.0.1');
  });
async function pick(from) {
  for (let p = from; p < from + 50; p++) if (await free(p)) return p;
  throw new Error('Nerasta laisvo prievado.');
}

async function main() {
  await mkdir(DATA, { recursive: true });
  const { version } = JSON.parse(await readFile(path.join(ROOT, 'package.json'), 'utf8'));
  let conf = existsSync(CONF) ? JSON.parse(await readFile(CONF, 'utf8')) : null;
  const first = !conf || conf.ready === false,
    { default: EmbeddedPostgres } = await import('embedded-postgres'),
    { default: pg } = await import('pg');
  if (!conf) {
    if (existsSync(DB)) await rename(DB, `${DB}-sena-${stamp()}`); // nustatymų nebėra, bet duomenys gali būti brangūs: netrinama
    conf = { password: randomBytes(24).toString('hex'), dbPort: await pick(54330), version, backup: 0, ready: false };
    await save(conf);
  }
  const url = (db = 'skelbora') => `postgres://skelbora:${conf.password}@127.0.0.1:${conf.dbPort}/${db}`;
  const alive = async () => {
    const c = new pg.Client({ connectionString: url('postgres'), connectionTimeoutMillis: 2000 });
    try {
      await c.connect();
      return true;
    } catch {
      return false;
    } finally {
      await c.end().catch(() => {});
    }
  };

  let log = '';
  const keep = m => {
    log = (log + m).slice(-4000);
  };
  let engine = null,
    orphan = 0;
  if (!first && (await alive())) {
    const site = `http://localhost:${conf.port}`;
    if (
      conf.port &&
      (await fetch(site + '/api/health/live', { signal: AbortSignal.timeout(2000) }).then(
        r => r.ok,
        () => false,
      ))
    ) {
      say(`\n  SKELBORA jau veikia: ${site}\n`);
      openBrowser(site);
      return;
    }
    orphan = Number((await readFile(path.join(DB, 'postmaster.pid'), 'utf8').catch(() => '')).split('\n')[0]) || 0; // langas anksčiau buvo uždarytas staiga: bazę perimame
  } else {
    if (!first && existsSync(DB)) {
      if (conf.version !== version || Date.now() - conf.backup > 864e5) await backup(conf);
      if (!(await free(conf.dbPort))) conf.dbPort = await pick(conf.dbPort + 1);
    }
    if (process.platform === 'win32' && !existsSync(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'vcruntime140.dll')))
      throw new Error(
        'Trūksta nemokamos „Microsoft“ dalies „Visual C++ Redistributable (x64)“.\nAtsisiųskite ją iš „Microsoft“, įdiekite ir vėl paleiskite SKELBORĄ:\n  https://aka.ms/vs/17/release/vc_redist.x64.exe',
      );
    engine = new EmbeddedPostgres({
      databaseDir: DB,
      user: 'skelbora',
      password: conf.password,
      port: conf.dbPort,
      persistent: true,
      authMethod: 'scram-sha-256',
      initdbFlags: ['--encoding=UTF8', '--locale=C'],
      postgresFlags: ['-c', 'listen_addresses=127.0.0.1'],
      onLog: keep,
      onError: e => keep(String(e)),
    });
    if (first || !existsSync(path.join(DB, 'PG_VERSION'))) {
      if (first) await rm(DB, { recursive: true, force: true }); // nebaigtas pirmas paleidimas: duomenų dar nebuvo
      say('Ruošiama duomenų bazė (tik pirmą kartą)...');
      await engine.initialise();
      conf.ready = true;
      await save(conf);
    }
    if (process.platform === 'win32') engine = await windowsEngine(conf.dbPort, keep);
    try {
      await engine.start();
    } catch {
      throw new Error('Duomenų bazė nepasileido.\n' + log.split('\n').slice(-12).join('\n'));
    }
  }
  const c = new pg.Client({ connectionString: url('postgres') });
  await c.connect();
  if (!(await c.query(`SELECT 1 FROM pg_database WHERE datname='skelbora'`)).rowCount) await c.query('CREATE DATABASE skelbora');
  await c.end();
  const port = (await free(4000)) ? 4000 : await pick(4001);
  Object.assign(conf, { version, port });
  conf.secret ??= randomBytes(32).toString('hex');
  await save(conf);
  Object.assign(process.env, {
    SECRET_KEY: conf.secret,
    DATABASE_URL: url(),
    UPLOAD_DIR: UP,
    PORT: String(port),
    HOST: '127.0.0.1',
    NODE_ENV: 'development',
    LOCAL_MODE: '1',
    PUBLIC_ORIGIN: '',
    TRUST_PROXY: '0',
  });
  process.env.PAYMENTS ??= 'sandbox';
  process.env.COURIER ??= 'sandbox';
  const { migrate } = await import('../src/migrate.js'),
    { q } = await import('../src/db.js');
  await migrate(m => say(m));
  const login = path.join(DATA, 'PRISIJUNGIMAS.txt');
  if (!(await q('SELECT 1 FROM users LIMIT 1')).rowCount) {
    const { seed } = await import('../src/seed.js'),
      password = randomBytes(5).toString('hex'),
      mails = await seed(password);
    await writeFile(
      login,
      `SKELBORA šiame kompiuteryje\r\n\r\nPavyzdiniai naudotojai:\r\n${mails.map(m => '  ' + m).join('\r\n')}\r\n\r\nVisų slaptažodis: ${password}\r\nAdministratorius: admin@demo.lt\r\n\r\nŠis failas skirtas tik bandymams.\r\n`,
    );
  }
  globalThis.SKELBORA_STOP = async () => {
    if (engine) await engine.stop().catch(() => {});
    else if (orphan && process.platform === 'win32') await (await windowsEngine(conf.dbPort, keep)).stop().catch(() => {});
    else if (orphan)
      try {
        process.kill(orphan, 'SIGINT');
      } catch {
        /* jau sustojo */
      }
  };
  await import('../src/server.js');
  const site = `http://localhost:${port}`;
  say(
    `\n  SKELBORA veikia:  ${site}\n  Laiškai:          ${site}/vietinis-pastas\n  Prisijungimai:    ${login}\n  Duomenys:         ${DATA}\n\n  Neuždarykite šio lango. Sustabdyti: Ctrl+C.\n`,
  );
  openBrowser(site);
}
/** „Windows“ sistemoje bazę valdo pg_ctl: jis numeta administratoriaus teises (su jomis PostgreSQL nepasileidžia) ir ją tvarkingai sustabdo. */
async function windowsEngine(port, keep) {
  const { pg_ctl } = await import('@embedded-postgres/windows-x64'),
    file = path.join(DATA, 'baze.log');
  const ctl = (...args) =>
    new Promise((ok, no) =>
      spawn(pg_ctl, args, { stdio: 'ignore', windowsHide: true })
        .on('error', no)
        .on('exit', code => (code ? no(new Error('pg_ctl ' + code)) : ok())),
    );
  return {
    async start() {
      await rm(file, { force: true });
      try {
        await ctl('start', '-w', '-t', '60', '-D', DB, '-l', file, '-o', `-p ${port} -c listen_addresses=127.0.0.1`);
      } catch (e) {
        keep(await readFile(file, 'utf8').catch(() => ''));
        throw e;
      }
    },
    stop: () => ctl('stop', '-w', '-t', '30', '-m', 'fast', '-D', DB),
  };
}
function openBrowser(site) {
  if (!process.env.NO_BROWSER) {
    const [cmd, args] =
      process.platform === 'win32'
        ? ['cmd', ['/c', 'start', '', site]]
        : process.platform === 'darwin'
          ? ['open', [site]]
          : ['xdg-open', [site]];
    spawn(cmd, args, { stdio: 'ignore', detached: true })
      .on('error', () => {})
      .unref();
  }
}
async function save(conf) {
  await writeFile(CONF + '.tmp', JSON.stringify(conf, null, 2), { mode: 0o600 });
  await rename(CONF + '.tmp', CONF);
}
/** Kopija daroma bazei neveikiant, todėl failai nesikeičia kopijavimo metu. Laikomos 5 naujausios. */
async function backup(conf) {
  const dir = path.join(DATA, 'kopijos'),
    to = path.join(dir, stamp());
  await mkdir(dir, { recursive: true });
  say('Daroma atsarginė kopija...');
  await cp(DB, path.join(to + '.tmp', 'baze'), { recursive: true });
  for (const d of [UP, UP + '-private']) if (existsSync(d)) await cp(d, path.join(to + '.tmp', path.basename(d)), { recursive: true });
  for (const f of ['nustatymai.json', 'PRISIJUNGIMAS.txt'])
    if (existsSync(path.join(DATA, f))) await cp(path.join(DATA, f), path.join(to + '.tmp', f));
  await rename(to + '.tmp', to);
  conf.backup = Date.now();
  const all = (await readdir(dir)).filter(n => /^\d{4}-/.test(n)).sort();
  for (const n of all.slice(0, -5)) await rm(path.join(dir, n), { recursive: true, force: true });
}
main().catch(e => {
  console.error('\nNepavyko paleisti SKELBOROS.\n' + (e?.message ?? e));
  process.exit(1);
});
