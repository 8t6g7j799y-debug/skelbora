// Užklausos serveriui.
import { DEMO, state } from './state.js';

export const features = async () => (state.feat ??= await api('GET', '/features'));

export async function api(method, url, body, raw) {
  if (DEMO) return DEMO.call(method, url, body);
  const read = method === 'GET',
    send = () =>
      fetch('/api' + url, {
        method,
        headers: { 'x-skelbora': '1', ...(body && { 'content-type': raw ? body.type : 'application/json' }) },
        body: body && (raw ? body : JSON.stringify(body)),
        // Silpname ryšyje užklausa gali kaboti be galo. Nuotraukoms laiko duodama daugiau.
        signal: AbortSignal.timeout?.(raw ? 120e3 : 25e3),
      });
  let r;
  try {
    r = await send();
    if (read && [502, 503, 504].includes(r.status)) throw new Error('serveris');
  } catch {
    // Skaityti galima kartoti saugiai, o veiksmo antrą kartą patys nesiunčiame.
    if (read && navigator.onLine !== false) {
      await new Promise(ok => setTimeout(ok, 700));
      r = await send().catch(() => null);
    } else r = null;
    if (!r)
      throw Object.assign(
        new Error(
          navigator.onLine === false
            ? `Nėra interneto ryšio.${read ? '' : ' Tai, ką įvedėte, nedingo.'}`
            : read
              ? 'Nepavyko pasiekti serverio. Patikrinkite interneto ryšį.'
              : 'Atsakymo nesulaukėme. Prieš bandydami dar kartą pasitikrinkite, ar veiksmas nepavyko.',
        ),
        { network: true },
      );
  }
  const data = await r.json().catch(() => ({}));
  if (!r.ok)
    throw Object.assign(new Error(data.error || 'Įvyko klaida.'), { status: r.status, needCode: data.needCode, suspended: data.suspended });
  return data;
}

export const refreshMe = async () => {
  const r = await api('GET', '/me');
  state.me = r.user;
  state.unread = r.unread ?? { notifications: 0, messages: 0 };
};
