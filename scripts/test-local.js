// Testai be Docker ir be įdiegtos PostgreSQL: laikina bazė sukuriama ir po testų ištrinama.
import { mkdtemp, rm } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import net from 'node:net';
import EmbeddedPostgres from 'embedded-postgres';

const port = await new Promise(ok => {
  const s = net.createServer().listen(0, '127.0.0.1', () => {
    const { port: p } = s.address();
    s.close(() => ok(p));
  });
});
const dir = await mkdtemp(path.join(tmpdir(), 'skelbora-testai-'));
const db = new EmbeddedPostgres({
  databaseDir: path.join(dir, 'baze'),
  user: 'skelbora',
  password: 'test',
  port,
  persistent: true,
  initdbFlags: ['--encoding=UTF8', '--locale=C'],
  onLog: () => {},
  onError: () => {},
});
let code;
try {
  await db.initialise();
  await db.start();
  await db.createDatabase('skelbora_test');
  code = await new Promise((ok, no) =>
    spawn(
      process.execPath,
      ['--test', '--test-concurrency=1', 'test/shared.test.js', 'test/api.test.js', 'test/deals.test.js', 'test/market.test.js'],
      {
        stdio: 'inherit',
        env: { ...process.env, TEST_DATABASE_URL: `postgres://skelbora:test@127.0.0.1:${port}/skelbora_test` },
      },
    )
      .on('error', no)
      .on('exit', ok),
  );
} finally {
  await db.stop().catch(() => {});
  await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }).catch(() => {});
}
process.exit(code ?? 1);
