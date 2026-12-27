import pg from 'pg';
try { process.loadEnvFile(); } catch { /* .env nebūtinas, jei kintamieji nustatyti kitur */ }
if (!process.env.DATABASE_URL) { console.error('Trūksta DATABASE_URL. Nukopijuokite .env.example į .env.'); process.exit(1); }
export const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 10 });
pool.on('error', e => console.error('DB ryšio klaida:', e.message));
export const q = (sql, args) => pool.query(sql, args);
/** Vykdo fn vienoje transakcijoje; klaidos atveju viskas atšaukiama. */
export async function tx(fn) {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const r = await fn(c);
    await c.query('COMMIT');
    return r;
  } catch (e) { await c.query('ROLLBACK').catch(() => {}); throw e; } finally { c.release(); }
}
