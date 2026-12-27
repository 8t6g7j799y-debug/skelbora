// Žinios iš karto: serveris per PostgreSQL NOTIFY praneša atidarytoms naršyklėms, kad atsirado kas nors naujo.
// Pats turinys nesiunčiamas, naršyklė jį pasiima įprasta užklausa, todėl galioja visos teisių taisyklės.
import pg from 'pg';
const CHANNEL = 'skelbora_live',
  PER_USER = 6,
  LIFE = 30 * 60e3; // po pusvalandžio jungiamasi iš naujo ir vėl tikrinamas prisijungimas
const open = new Map(); // naudotojas → atviri ryšiai
let listening = null,
  stopped = false;
/** Kviečiama toje pačioje transakcijoje: žinia iškeliauja tik jai pavykus. */
export const ping = (c, userId, type, link = '') =>
  c.query('SELECT pg_notify($1,$2)', [CHANNEL, JSON.stringify({ u: userId, t: type, l: link })]);

function listen() {
  if (listening || stopped) return;
  const c = new pg.Client({ connectionString: process.env.DATABASE_URL });
  listening = c;
  const again = e => {
    if (listening !== c) return;
    listening = null;
    if (stopped) return;
    if (e) console.error('Gyvos žinios:', e.message);
    c.end().catch(() => {});
    setTimeout(listen, 3000).unref();
  };
  c.on('error', again);
  c.on('end', () => again());
  c.on('notification', m => {
    const x = JSON.parse(m.payload);
    for (const res of open.get(x.u) ?? []) res.write(`event: ${x.t}\ndata: ${JSON.stringify({ link: x.l })}\n\n`);
  });
  c.connect()
    .then(() => c.query('LISTEN ' + CHANNEL))
    .then(() => {
      // Nutrūkus ryšiui galėjo būti praleistų žinių, todėl naršyklės pasitikrina.
      for (const set of open.values()) for (const res of set) res.write('event: note\ndata: {}\n\n');
    })
    .catch(again);
}
export function live(req, res) {
  const id = req.user.id,
    set = open.get(id) ?? new Set();
  open.set(id, set);
  if (set.size >= PER_USER) set.values().next().value.end(); // seniausias langas prisijungs, kai jo vėl reikės
  listen();
  res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', 'X-Accel-Buffering': 'no' });
  res.flushHeaders();
  res.write('retry: 4000\n\n');
  set.add(res);
  const beat = setInterval(() => res.write(':\n\n'), 25e3),
    life = setTimeout(() => res.end(), LIFE);
  const done = () => {
    clearInterval(beat);
    clearTimeout(life);
    set.delete(res);
    if (!set.size && open.get(id) === set) open.delete(id);
  };
  res.on('close', done);
  res.on('error', done);
}
export async function stopLive() {
  stopped = true;
  for (const set of open.values()) for (const res of set) res.end();
  const c = listening;
  listening = null;
  await c?.end().catch(() => {});
}
