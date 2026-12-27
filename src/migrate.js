import { readdir, readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { pool } from './db.js';
const dir = new URL('../migrations/', import.meta.url);

export async function migrate(log = console.log) {
  const c = await pool.connect();
  try {
    await c.query('SELECT pg_advisory_lock(726353)');
    await c.query(
      'CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, sha256 text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())',
    );
    const done = new Map((await c.query('SELECT name, sha256 FROM schema_migrations')).rows.map(r => [r.name, r.sha256]));
    for (const name of (await readdir(dir)).filter(f => f.endsWith('.sql')).sort()) {
      const sql = (await readFile(new URL(name, dir), 'utf8')).replace(/\r\n/g, '\n');
      const hash = createHash('sha256').update(sql).digest('hex');
      if (done.has(name)) {
        if (done.get(name) !== hash) throw new Error(`Migracija ${name} pakeista po pritaikymo. Kurkite naują migraciją.`);
        continue;
      }
      try {
        await c.query('BEGIN');
        await c.query(sql);
        await c.query('INSERT INTO schema_migrations (name, sha256) VALUES ($1,$2)', [name, hash]);
        await c.query('COMMIT');
        log(`Pritaikyta: ${name}`);
      } catch (e) {
        await c.query('ROLLBACK');
        throw e;
      }
    }
  } finally {
    await c.query('SELECT pg_advisory_unlock(726353)').catch(() => {});
    c.release();
  }
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    await migrate();
    console.log('Duomenų bazė paruošta.');
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  }
  await pool.end();
}
