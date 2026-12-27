// Naudojimas: node scripts/make-admin.js el@pastas.lt
import { pool } from '../src/db.js';
const { rowCount } = await pool.query(`UPDATE users SET role='admin' WHERE lower(email)=lower($1) AND status='active'`, [
  process.argv[2] ?? '',
]);
console.log(rowCount ? 'Administratoriaus teisės suteiktos.' : 'Tokio aktyvaus naudotojo nėra. Pirmiausia užsiregistruokite svetainėje.');
await pool.end();
